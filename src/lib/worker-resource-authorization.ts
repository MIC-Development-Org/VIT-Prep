import { createHash, timingSafeEqual } from 'node:crypto';

const RESOURCE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OBJECT_KEY_PATTERN = /^uploads\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;
const MIME_TYPE_PATTERN = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i;

export type CurrentUser = {
  id: string;
  role: 'student' | 'contributor' | 'moderator' | 'admin';
  disabled: boolean;
};

export type ResourceFile = {
  id: string;
  uploaderId: string;
  objectKey: string;
  contentType: string;
  contentLength: number;
  status: 'PENDING' | 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED';
  visibility: 'PUBLIC' | 'PRIVATE';
  deletedAt: Date | null;
};

export type WorkerAuthorizationDependencies = {
  serviceToken: string | undefined;
  getSessionUserId: (request: Request) => Promise<string | null>;
  getUserById: (id: string) => Promise<CurrentUser | null>;
  getResourceById: (id: string) => Promise<ResourceFile | null>;
};

type AuthorizationRequest = {
  resourceId: string;
  operation: 'file-delivery';
  method: 'GET' | 'HEAD';
};

function noStoreHeaders(): HeadersInit {
  return {
    'Cache-Control': 'no-store',
    'CDN-Cache-Control': 'no-store',
    'Cloudflare-CDN-Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
}

function jsonResponse(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: noStoreHeaders() });
}

function verifyServiceToken(header: string | null, expectedToken: string | undefined) {
  if (!expectedToken || expectedToken.length < 32) return 'unconfigured';
  if (!header?.startsWith('Bearer ')) return 'invalid';

  const supplied = header.slice('Bearer '.length);
  if (!supplied) return 'invalid';

  const expectedDigest = createHash('sha256').update(expectedToken).digest();
  const suppliedDigest = createHash('sha256').update(supplied).digest();
  return timingSafeEqual(expectedDigest, suppliedDigest) ? 'valid' : 'invalid';
}

function parseAuthorizationRequest(value: unknown): AuthorizationRequest | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const body = value as Record<string, unknown>;
  const keys = Object.keys(body).sort();
  if (
    keys.length !== 3 ||
    keys[0] !== 'method' ||
    keys[1] !== 'operation' ||
    keys[2] !== 'resourceId' ||
    typeof body.resourceId !== 'string' ||
    !RESOURCE_ID_PATTERN.test(body.resourceId) ||
    body.operation !== 'file-delivery' ||
    (body.method !== 'GET' && body.method !== 'HEAD')
  ) {
    return null;
  }

  return {
    resourceId: body.resourceId.toLowerCase(),
    operation: 'file-delivery',
    method: body.method,
  };
}

async function readJsonBody(request: Request, maxBytes: number) {
  const reader = request.body?.getReader();
  if (!reader) return { text: '', tooLarge: false };

  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return { text: '', tooLarge: true };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return {
    text: new TextDecoder('utf-8', { fatal: true }).decode(body),
    tooLarge: false,
  };
}

function isValidObjectKey(objectKey: string) {
  return (
    objectKey.length <= 1024 &&
    OBJECT_KEY_PATTERN.test(objectKey) &&
    !objectKey.split('/').some((segment) => segment === '.' || segment === '..')
  );
}

function deny() {
  return new Response(null, { status: 404, headers: noStoreHeaders() });
}

export function createWorkerAuthorizationHandler(
  dependencies: WorkerAuthorizationDependencies,
) {
  return async function POST(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return new Response(null, {
        status: 405,
        headers: { ...noStoreHeaders(), Allow: 'POST' },
      });
    }

    const tokenResult = verifyServiceToken(
      request.headers.get('authorization'),
      dependencies.serviceToken,
    );
    if (tokenResult === 'unconfigured') {
      return jsonResponse({ error: 'Authorization service is unavailable.' }, 503);
    }
    if (tokenResult !== 'valid') {
      return jsonResponse({ error: 'Authentication required.' }, 401);
    }

    const contentType = request.headers
      .get('content-type')
      ?.split(';', 1)[0]
      .trim()
      .toLowerCase();
    if (contentType !== 'application/json') {
      return jsonResponse({ error: 'Invalid request.' }, 415);
    }

    const contentLength = request.headers.get('content-length');
    if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > 2048)) {
      return jsonResponse({ error: 'Invalid request.' }, 413);
    }

    let text: string;
    try {
      const body = await readJsonBody(request, 2048);
      if (body.tooLarge) return jsonResponse({ error: 'Invalid request.' }, 413);
      text = body.text;
    } catch {
      return jsonResponse({ error: 'Invalid request.' }, 400);
    }

    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return jsonResponse({ error: 'Invalid request.' }, 400);
    }

    const input = parseAuthorizationRequest(value);
    if (!input) return jsonResponse({ error: 'Invalid request.' }, 400);

    try {
      const sessionUserId = await dependencies.getSessionUserId(request);
      const [resource, user] = await Promise.all([
        dependencies.getResourceById(input.resourceId),
        sessionUserId ? dependencies.getUserById(sessionUserId) : Promise.resolve(null),
      ]);

      if (
        !resource ||
        resource.deletedAt ||
        resource.id.toLowerCase() !== input.resourceId ||
        !isValidObjectKey(resource.objectKey) ||
        !MIME_TYPE_PATTERN.test(resource.contentType) ||
        !Number.isSafeInteger(resource.contentLength) ||
        resource.contentLength < 1
      ) {
        return deny();
      }

      if (sessionUserId && (!user || user.id !== sessionUserId || user.disabled)) {
        return deny();
      }

      if (resource.status !== 'APPROVED') return deny();

      const isPublic = resource.visibility === 'PUBLIC';
      const isOwner = Boolean(user && user.id === resource.uploaderId);
      if (!isPublic && !isOwner) return deny();

      return jsonResponse(
        {
          authorized: true,
          resourceId: resource.id,
          objectKey: resource.objectKey,
          contentType: resource.contentType,
          contentLength: resource.contentLength,
          status: resource.status,
          visibility: resource.visibility,
          cacheClassification: isPublic ? 'PUBLIC' : 'PRIVATE',
        },
        200,
      );
    } catch {
      return jsonResponse({ error: 'Authorization service is unavailable.' }, 503);
    }
  };
}
