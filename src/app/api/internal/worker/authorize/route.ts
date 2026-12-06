import { eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { uploadRecords } from '@/db/schema';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { createWorkerAuthorizationHandler } from '@/lib/worker-resource-authorization';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  return createWorkerAuthorizationHandler({
    serviceToken: process.env.WORKER_AUTH_TOKEN,
    getRequesterIdentity: resolveRequesterIdentity,
    getResourceById: async (id) => {
      const [resource] = await getDb()
        .select({
          id: uploadRecords.id,
          uploaderId: uploadRecords.uploaderId,
          objectKey: uploadRecords.objectKey,
          contentType: uploadRecords.contentType,
          contentLength: uploadRecords.size,
          status: uploadRecords.status,
          visibility: uploadRecords.visibility,
          deletedAt: uploadRecords.deletedAt,
        })
        .from(uploadRecords)
        .where(eq(uploadRecords.id, id))
        .limit(1);

      if (
        !resource ||
        !['PENDING', 'APPROVED', 'CHANGES_REQUESTED', 'REJECTED'].includes(
          resource.status,
        ) ||
        !['PUBLIC', 'PRIVATE'].includes(resource.visibility)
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
          | 'PENDING'
          | 'APPROVED'
          | 'CHANGES_REQUESTED'
          | 'REJECTED',
        visibility: resource.visibility as 'PUBLIC' | 'PRIVATE',
        deletedAt: resource.deletedAt,
      };
    },
  })(request);
}
