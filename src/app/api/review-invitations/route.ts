import { and, eq, isNull } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import {
  resourceCatalog,
  resourceFiles,
  resourceReviewAssignments,
} from '@/db/schema';
import { resolveRequesterIdentity } from '@/lib/requester-identity';

function response(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'CDN-Cache-Control': 'no-store',
      'Cloudflare-CDN-Cache-Control': 'no-store',
    },
  });
}

export async function GET(request: Request) {
  await connection();
  try {
    const identity = await resolveRequesterIdentity(request);
    if (identity.kind !== 'user') {
      return response({ error: 'Authentication required.' }, 401);
    }

    const invitations = await getDb()
      .select({
        id: resourceReviewAssignments.id,
        resourceId: resourceFiles.id,
        title: resourceCatalog.title,
        subjectCode: resourceCatalog.subjectCode,
        moduleNumber: resourceCatalog.moduleNumber,
        invitedAt: resourceReviewAssignments.invitedAt,
      })
      .from(resourceReviewAssignments)
      .innerJoin(
        resourceFiles,
        eq(resourceFiles.id, resourceReviewAssignments.resourceId),
      )
      .innerJoin(
        resourceCatalog,
        eq(resourceCatalog.resourceId, resourceFiles.id),
      )
      .where(
        and(
          eq(resourceReviewAssignments.reviewerId, identity.id),
          eq(resourceReviewAssignments.invitationStatus, 'PENDING'),
          eq(resourceReviewAssignments.assignmentStatus, 'CLOSED'),
          eq(
            resourceReviewAssignments.resourceVersion,
            resourceFiles.currentVersion,
          ),
          eq(resourceFiles.status, 'PND'),
          isNull(resourceFiles.deletedAt),
        ),
      );

    return response(
      invitations.map((invitation) => ({
        ...invitation,
        invitedAt: invitation.invitedAt?.toISOString() ?? null,
      })),
    );
  } catch (error) {
    console.error('Reviewer invitation lookup failed.', error);
    return response({ error: 'Invitations are temporarily unavailable.' }, 503);
  }
}
