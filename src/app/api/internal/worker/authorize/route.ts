import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { resourceFiles, resourceReviewAssignments } from '@/db/schema';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { createWorkerAuthorizationHandler } from '@/lib/worker-resource-authorization';
import {
  createGuestIdentityToken,
  GUEST_COOKIE_NAME,
  GUEST_IDENTITY_MAX_AGE,
} from '@/lib/guest-identity';

function cookieHeader(token: string): string {
  return `${GUEST_COOKIE_NAME}=${token}; Path=/; Max-Age=${GUEST_IDENTITY_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
}

export async function POST(request: Request) {
  let newGuestCookie: string | null = null;
  const handler = createWorkerAuthorizationHandler({
    serviceToken: process.env.WORKER_AUTH_TOKEN,
    getRequesterIdentity: async (incomingRequest) => {
      const identity = await resolveRequesterIdentity(incomingRequest);
      if (identity.kind !== 'anonymous') return identity;

      const secret = process.env.AUTH_SECRET;
      if (!secret) throw new Error('Guest identity is not configured.');
      const guest = await createGuestIdentityToken(secret);
      newGuestCookie = cookieHeader(guest.token);
      return { kind: 'guest', id: guest.id };
    },
    getResourceById: async (id) => {
      const [resource] = await getDb()
        .select({
          id: resourceFiles.id,
          uploaderId: resourceFiles.uploaderId,
          objectKey: resourceFiles.objectKey,
          contentType: resourceFiles.contentType,
          contentLength: resourceFiles.contentLength,
          status: resourceFiles.status,
          visibility: resourceFiles.visibility,
          deletedAt: resourceFiles.deletedAt,
          currentVersion: resourceFiles.currentVersion,
        })
        .from(resourceFiles)
        .where(eq(resourceFiles.id, id))
        .limit(1);

      if (
        !resource ||
        ![
          'DFT',
          'PND',
          'APR',
          'REJ',
          'CHG',
          'WDR',
          'ARC',
          'DEL',
        ].includes(resource.status) ||
        !['UNP', 'PUB'].includes(resource.visibility)
      ) {
        return null;
      }
      return {
        id: resource.id,
        uploaderId: resource.uploaderId,
        objectKey: resource.objectKey,
        contentType: resource.contentType,
        contentLength: resource.contentLength,
        status: resource.status as
          | 'DFT'
          | 'PND'
          | 'APR'
          | 'REJ'
          | 'CHG'
          | 'WDR'
          | 'ARC'
          | 'DEL',
        visibility: resource.visibility as 'UNP' | 'PUB',
        deletedAt: resource.deletedAt,
        currentVersion: resource.currentVersion,
      };
    },
    hasActiveReviewer: async (resourceId, userId, resourceVersion) => {
      const [assignment] = await getDb()
        .select({ id: resourceReviewAssignments.id })
        .from(resourceReviewAssignments)
        .where(
          and(
            eq(resourceReviewAssignments.resourceId, resourceId),
            eq(resourceReviewAssignments.reviewerId, userId),
            eq(resourceReviewAssignments.resourceVersion, resourceVersion),
            eq(resourceReviewAssignments.assignmentStatus, 'ACTIVE'),
          ),
        )
        .limit(1);
      return Boolean(assignment);
    },
  });
  const response = await handler(request);

  if (!newGuestCookie || response.status !== 200) return response;
  const headers = new Headers(response.headers);
  headers.append('Set-Cookie', newGuestCookie);
  headers.set('Cache-Control', 'no-store');
  headers.set('CDN-Cache-Control', 'no-store');
  headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
