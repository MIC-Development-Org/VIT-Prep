import { eq } from 'drizzle-orm';
import { auth } from '@/auth';
import { getDb } from '@/db/client';
import { resourceFiles, users } from '@/db/schema';
import { createWorkerAuthorizationHandler } from '@/lib/worker-resource-authorization';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  return createWorkerAuthorizationHandler({
    serviceToken: process.env.WORKER_AUTH_TOKEN,
    getSessionUserId: async () => {
      const session = await auth();
      return session?.user?.id ?? null;
    },
    getUserById: async (id) => {
      const [user] = await getDb()
        .select({
          id: users.id,
          role: users.role,
          disabled: users.disabled,
        })
        .from(users)
        .where(eq(users.id, id))
        .limit(1);

      if (
        !user ||
        !['student', 'contributor', 'moderator', 'admin'].includes(user.role)
      ) {
        return null;
      }
      return {
        id: user.id,
        role: user.role as 'student' | 'contributor' | 'moderator' | 'admin',
        disabled: user.disabled,
      };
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
        })
        .from(resourceFiles)
        .where(eq(resourceFiles.id, id))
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
