import { connection, NextResponse } from 'next/server';
import { getCanonicalUserId, getCollections } from '@/db/client';
import { resolveRequesterIdentity } from '@/lib/requester-identity';

function jsonNoStore(body: unknown, status = 200) {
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
      return jsonNoStore({ error: 'Moderator permission required.' }, 403);
    }

    const {
      resourceFiles,
      resourceCatalog,
      resourceReviewEvents,
      resourceReports,
      users,
    } = await getCollections();

    const [pendingCount, events, reportRows] = await Promise.all([
      resourceFiles.countDocuments({ deletedAt: null, status: 'PND' }),
      resourceReviewEvents
        .find({})
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray(),
      resourceReports.find({}).sort({ createdAt: -1 }).toArray(),
    ]);

    const resourceIds = [
      ...new Set([
        ...events.map((e) => e.resourceId),
        ...reportRows.map((r) => r.resourceId),
      ]),
    ];
    const actorIds = [
      ...new Set([
        ...events.flatMap((e) => (e.actorId ? [e.actorId] : [])),
        ...reportRows.flatMap((r) =>
          r.reporterUserId ? [r.reporterUserId] : [],
        ),
      ]),
    ];

    const [catalogRows, userRows] = await Promise.all([
      resourceIds.length > 0
        ? resourceCatalog
            .find({ resourceId: { $in: resourceIds } })
            .toArray()
        : [],
      actorIds.length > 0
        ? users
            .find(
              {},
              { projection: { _id: 1, id: 1, name: 1, email: 1 } },
            )
            .toArray()
        : [],
    ]);

    const titlesByResource = new Map(
      catalogRows.map((c) => [c.resourceId, c.title]),
    );
    const userNames = new Map(
      userRows.map((u) => [getCanonicalUserId(u), u.name || u.email]),
    );

    return jsonNoStore({
      summary: {
        pendingCount,
        openReportsCount: reportRows.filter((r) => r.status !== 'RESOLVED').length,
        totalEventsCount: events.length,
      },
      moderationLogs: events.map((event) => ({
        id: event.id,
        resourceId: event.resourceId,
        resourceTitle: titlesByResource.get(event.resourceId) ?? 'Resource',
        action: event.eventType,
        moderatorName: event.actorId
          ? userNames.get(event.actorId) ?? 'Former account'
          : 'Guest',
        timestamp: event.createdAt.toISOString(),
        reason: event.comment ?? undefined,
      })),
      reports: reportRows.map((record) => ({
        id: record.id,
        resourceId: record.resourceId,
        resourceTitle: titlesByResource.get(record.resourceId) ?? 'Resource',
        reason: record.reason,
        notes: record.notes,
        reportedBy: record.reporterUserId
          ? userNames.get(record.reporterUserId) ?? 'Former account'
          : 'Guest',
        timestamp: record.createdAt.toISOString(),
        resolved: record.status === 'RESOLVED',
      })),
    });
  } catch (error) {
    console.error('Moderator queue lookup failed.', error);
    return jsonNoStore(
      { error: 'Moderator queue is temporarily unavailable.' },
      503,
    );
  }
}
