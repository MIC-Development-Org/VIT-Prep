import { connection, NextResponse } from 'next/server';
import { getCollections } from '@/db/client';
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

    const { resourceReviewAssignments, resourceFiles, resourceCatalog } =
      await getCollections();

    const assignments = await resourceReviewAssignments
      .find({
        reviewerId: identity.id,
        invitationStatus: 'PENDING',
        assignmentStatus: 'CLOSED',
      })
      .toArray();

    const resourceIds = [...new Set(assignments.map((a) => a.resourceId))];
    if (resourceIds.length === 0) {
      return response([]);
    }

    const [files, catalogs] = await Promise.all([
      resourceFiles
        .find({
          id: { $in: resourceIds },
          status: 'PND',
          deletedAt: null,
        })
        .toArray(),
      resourceCatalog.find({ resourceId: { $in: resourceIds } }).toArray(),
    ]);

    const fileById = new Map(files.map((f) => [f.id, f]));
    const catalogById = new Map(catalogs.map((c) => [c.resourceId, c]));

    const invitations = assignments
      .map((assignment) => {
        const file = fileById.get(assignment.resourceId);
        const catalog = catalogById.get(assignment.resourceId);
        if (!file || !catalog) return null;
        if (assignment.resourceVersion !== file.currentVersion) return null;
        return {
          id: assignment.id,
          resourceId: file.id,
          title: catalog.title,
          subjectCode: catalog.subjectCode,
          moduleNumber: catalog.moduleNumber,
          invitedAt: assignment.invitedAt?.toISOString() ?? null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return response(invitations);
  } catch (error) {
    console.error('Reviewer invitation lookup failed.', error);
    return response({ error: 'Invitations are temporarily unavailable.' }, 503);
  }
}
