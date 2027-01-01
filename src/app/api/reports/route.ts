import { connection, NextResponse } from 'next/server';
import { getCanonicalUserId, getCollections } from '@/db/client';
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
    if (
      identity.kind !== 'user' ||
      (identity.role !== 'moderator' && identity.role !== 'admin')
    ) {
      return response({ error: 'Moderation permission required.' }, 403);
    }

    const { resourceReports, resourceCatalog, users } = await getCollections();
    const records = await resourceReports
      .find({})
      .sort({ createdAt: -1 })
      .toArray();

    const resourceIds = [...new Set(records.map((r) => r.resourceId))];
    const [catalogRows, userRows] = await Promise.all([
      resourceIds.length > 0
        ? resourceCatalog
            .find({ resourceId: { $in: resourceIds } })
            .toArray()
        : [],
      records.some((r) => r.reporterUserId)
        ? users
            .find({}, { projection: { _id: 1, id: 1, name: 1, email: 1 } })
            .toArray()
        : [],
    ]);

    const titlesByResource = new Map(
      catalogRows.map((c) => [c.resourceId, c.title]),
    );
    const reporterNames = new Map(
      userRows.map((u) => [getCanonicalUserId(u), u.name || u.email]),
    );

    return response(
      records.map((record) => ({
        id: record.id,
        resourceId: record.resourceId,
        resourceTitle: titlesByResource.get(record.resourceId) ?? 'Resource',
        reason: record.reason,
        notes: record.notes,
        reportedBy: record.reporterUserId
          ? reporterNames.get(record.reporterUserId) ?? 'Former account'
          : 'Guest',
        timestamp: record.createdAt.toISOString(),
        resolved: record.status === 'RESOLVED',
      })),
    );
  } catch (error) {
    console.error('Resource reports lookup failed.', error);
    return response({ error: 'Reports are temporarily unavailable.' }, 503);
  }
}
