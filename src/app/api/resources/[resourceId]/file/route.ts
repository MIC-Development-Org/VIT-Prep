import { and, eq, or } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import {
  resourceFiles,
  resourceReviewAssignments,
  resourceReviewEvents,
  resourceFileVersions,
} from '@/db/schema';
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

type RouteContext = {
  params: Promise<{ resourceId: string }>;
};

const MAX_MULTIPART_SIZE = MAX_FILE_SIZE + 1024 * 1024;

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
    [current] = await getDb()
      .select()
      .from(resourceFiles)
      .where(eq(resourceFiles.id, resourceId))
      .limit(1);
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
    const replaced = await getDb().transaction(async (transaction) => {
      const [locked] = await transaction
        .select()
        .from(resourceFiles)
        .where(eq(resourceFiles.id, resourceId))
        .for('update')
        .limit(1);
      if (
        !locked ||
        locked.currentVersion !== current.currentVersion ||
        !canPerformResourceOperation(locked, identity, 'RF')
      ) {
        return false;
      }

      await transaction.insert(resourceFileVersions).values({
        resourceId,
        version: locked.currentVersion,
        objectKey: locked.objectKey,
        contentType: locked.contentType,
        contentLength: locked.contentLength,
        createdBy: identity.id,
      });
      await transaction
        .update(resourceFiles)
        .set({
          objectKey: uploadedObjectKey,
          contentType: file.type,
          contentLength: file.size,
          currentVersion: locked.currentVersion + 1,
        })
        .where(eq(resourceFiles.id, resourceId));
      const staleAssignments = await transaction
        .select({
          id: resourceReviewAssignments.id,
          reviewerId: resourceReviewAssignments.reviewerId,
        })
        .from(resourceReviewAssignments)
        .where(
          and(
            eq(resourceReviewAssignments.resourceId, resourceId),
            or(
              eq(resourceReviewAssignments.assignmentStatus, 'ACTIVE'),
              eq(resourceReviewAssignments.invitationStatus, 'PENDING'),
              eq(resourceReviewAssignments.invitationStatus, 'REQUESTED'),
            ),
          ),
        );
      for (const assignment of staleAssignments) {
        await transaction
          .update(resourceReviewAssignments)
          .set({
            assignmentStatus: 'REVOKED',
            invitationStatus: 'REVOKED',
            closedAt: new Date(),
          })
          .where(eq(resourceReviewAssignments.id, assignment.id));
        await transaction.insert(resourceReviewEvents).values({
          resourceId,
          actorId: identity.id,
          assignmentId: assignment.id,
          targetUserId: assignment.reviewerId,
          eventType: 'REVOKED',
          fromStatus: locked.status,
          toStatus: locked.status,
          resourceVersion: locked.currentVersion,
        });
      }
      await transaction.insert(resourceReviewEvents).values({
        resourceId,
        actorId: identity.id,
        eventType: 'FILE_REPLACED',
        fromStatus: locked.status,
        toStatus: locked.status,
        resourceVersion: locked.currentVersion + 1,
      });
      return true;
    });
    if (!replaced) {
      await deleteObject(uploadedObjectKey);
      return response({ error: 'Resource changed during replacement.' }, 409);
    }
    return response({ replaced: true, version: current.currentVersion + 1 }, 200);
  } catch (error) {
    await deleteObject(uploadedObjectKey).catch((cleanupError) => {
      console.error('Unregistered replacement cleanup failed.', cleanupError);
    });
    console.error('Resource file replacement failed.', error);
    return response({ error: 'File replacement is temporarily unavailable.' }, 503);
  }
}
