import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCollections } from '@/db/client';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { canPerformResourceOperation } from '@/lib/resource-access';
import { isResourceId } from '@/lib/resource-url';
import {
  contentTypeMatchesFilename,
  hasValidFileSignature,
  isAllowedContentType,
  isValidFilename,
  MAX_FILE_SIZE,
  validateFileDetails,
} from '@/lib/file-validation';
import {
  createObjectKey,
  deleteObject,
  getObjectMetadata,
  getObjectPrefix,
  uploadObject,
} from '@/lib/storage';
import { serveSecondaryResourceFile } from '@/lib/secondary-resource-file';

type RouteContext = {
  params: Promise<{ resourceId: string }>;
};

const MAX_MULTIPART_SIZE = MAX_FILE_SIZE + 1024 * 1024;

export async function GET(request: Request, context: RouteContext) {
  const { resourceId } = await context.params;
  return serveSecondaryResourceFile(request, resourceId, false);
}

export async function HEAD(request: Request, context: RouteContext) {
  const { resourceId } = await context.params;
  return serveSecondaryResourceFile(request, resourceId, true);
}

function response(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'CDN-Cache-Control': 'no-store',
      'Cloudflare-CDN-Cache-Control': 'no-store',
    },
  });
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_MULTIPART_SIZE) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function POST(request: Request, context: RouteContext) {
  let identity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Resource replacement identity lookup failed.', error);
    return response({ error: 'File replacement is temporarily unavailable.' }, 503);
  }
  if (identity.kind !== 'user') {
    return response({ error: 'Authentication required.' }, 401);
  }

  const { resourceId } = await context.params;
  if (!isResourceId(resourceId)) {
    return response({ error: 'Resource not found.' }, 404);
  }

  const contentLength = request.headers.get('content-length');
  if (
    contentLength &&
    (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_MULTIPART_SIZE)
  ) {
    return response({ error: 'Upload exceeds the 25 MB file limit.' }, 413);
  }

  let body: Uint8Array | null;
  try {
    body = await readBody(request);
  } catch (error) {
    console.error('Replacement request body could not be read.', error);
    return response({ error: 'Unable to read replacement file.' }, 400);
  }
  if (!body) {
    return response({ error: 'Upload exceeds the 25 MB file limit.' }, 413);
  }

  let file: File;
  try {
    const headers = new Headers(request.headers);
    headers.delete('content-length');
    const bodyBuffer = new ArrayBuffer(body.byteLength);
    new Uint8Array(bodyBuffer).set(body);
    const formData = await new Request(request.url, {
      method: 'POST',
      headers,
      body: new Blob([bodyBuffer]),
    }).formData();
    const keys = [...formData.keys()];
    const files = formData.getAll('file');
    if (
      keys.length !== 1 ||
      keys[0] !== 'file' ||
      files.length !== 1 ||
      !(files[0] instanceof File)
    ) {
      return response({ error: 'A single replacement file is required.' }, 400);
    }
    file = files[0];
  } catch {
    return response({ error: 'Invalid multipart replacement.' }, 400);
  }

  if (
    !isValidFilename(file.name) ||
    !isAllowedContentType(file.type) ||
    !contentTypeMatchesFilename(file.name, file.type) ||
    validateFileDetails(file.name, file.type, file.size)
  ) {
    return response({ error: 'Invalid replacement file.' }, 400);
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(await file.arrayBuffer());
  } catch (error) {
    console.error('Replacement file could not be read.', error);
    return response({ error: 'Unable to read replacement file.' }, 400);
  }
  if (!hasValidFileSignature(bytes, file.type)) {
    return response({ error: 'File content does not match its content type.' }, 400);
  }

  let current;
  try {
    const { resourceFiles } = await getCollections();
    current = await resourceFiles.findOne({ id: resourceId });
  } catch (error) {
    console.error('Resource replacement lookup failed.', error);
    return response({ error: 'File replacement is temporarily unavailable.' }, 503);
  }
  if (!current || !canPerformResourceOperation(current, identity, 'RF')) {
    return response({ error: 'Resource not found or replacement is not permitted.' }, 404);
  }

  let objectKey: string | null = null;
  try {
    objectKey = createObjectKey(identity.id, file.name);
    await uploadObject(objectKey, bytes, file.type);
    const metadata = await getObjectMetadata(objectKey);
    const prefix = await getObjectPrefix(objectKey);
    if (
      metadata.ContentLength !== file.size ||
      metadata.ContentType !== file.type ||
      !hasValidFileSignature(prefix, file.type)
    ) {
      await deleteObject(objectKey);
      objectKey = null;
      return response({ error: 'Stored replacement did not verify.' }, 502);
    }
  } catch (error) {
    if (objectKey) {
      await deleteObject(objectKey).catch((cleanupError) => {
        console.error('Unverified replacement cleanup failed.', cleanupError);
      });
    }
    console.error('B2 replacement verification failed.', error);
    return response({ error: 'Replacement file could not be verified.' }, 502);
  }
  const uploadedObjectKey = objectKey;
  if (!uploadedObjectKey) {
    return response({ error: 'Replacement file could not be verified.' }, 502);
  }

  try {
    const {
      resourceFiles,
      resourceFileVersions,
      resourceReviewAssignments,
      resourceReviewEvents,
    } = await getCollections();

    const updated = await resourceFiles.findOneAndUpdate(
      { id: resourceId, currentVersion: current.currentVersion },
      {
        $set: {
          objectKey: uploadedObjectKey,
          contentType: file.type,
          contentLength: file.size,
        },
        $inc: { currentVersion: 1 },
      },
      { returnDocument: 'before' },
    );

    if (!updated || !canPerformResourceOperation(updated, identity, 'RF')) {
      await deleteObject(uploadedObjectKey);
      return response({ error: 'Resource changed during replacement.' }, 409);
    }

    await resourceFileVersions.insertOne({
      id: randomUUID(),
      resourceId,
      version: updated.currentVersion,
      objectKey: updated.objectKey,
      contentType: updated.contentType,
      contentLength: updated.contentLength,
      createdBy: identity.id,
      createdAt: new Date(),
    });

    const staleAssignments = await resourceReviewAssignments
      .find({
        resourceId,
        $or: [
          { assignmentStatus: 'ACTIVE' },
          { invitationStatus: 'PENDING' },
          { invitationStatus: 'REQUESTED' },
        ],
      })
      .toArray();

    for (const assignment of staleAssignments) {
      await resourceReviewAssignments.updateOne(
        { id: assignment.id },
        {
          $set: {
            assignmentStatus: 'REVOKED',
            invitationStatus: 'REVOKED',
            closedAt: new Date(),
          },
        },
      );
      await resourceReviewEvents.insertOne({
        id: randomUUID(),
        resourceId,
        actorId: identity.id,
        assignmentId: assignment.id,
        targetUserId: assignment.reviewerId,
        eventType: 'REVOKED',
        fromStatus: updated.status,
        toStatus: updated.status,
        resourceVersion: updated.currentVersion,
        comment: null,
        createdAt: new Date(),
      });
    }

    await resourceReviewEvents.insertOne({
      id: randomUUID(),
      resourceId,
      assignmentId: null,
      actorId: identity.id,
      targetUserId: null,
      eventType: 'FILE_REPLACED',
      fromStatus: updated.status,
      toStatus: updated.status,
      resourceVersion: updated.currentVersion + 1,
      comment: null,
      createdAt: new Date(),
    });

    return response({ replaced: true, version: current.currentVersion + 1 }, 200);
  } catch (error) {
    await deleteObject(uploadedObjectKey).catch((cleanupError) => {
      console.error('Unregistered replacement cleanup failed.', cleanupError);
    });
    console.error('Resource file replacement failed.', error);
    return response({ error: 'File replacement is temporarily unavailable.' }, 503);
  }
}
