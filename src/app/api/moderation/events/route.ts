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

    const { resourceReviewEvents, resourceCatalog, users } =
      await getCollections();

    const events = await resourceReviewEvents
      .find({})
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();

    const resourceIds = [...new Set(events.map((e) => e.resourceId))];
    const [catalogRows, userRows] = await Promise.all([
      resourceIds.length > 0
        ? resourceCatalog
            .find({ resourceId: { $in: resourceIds } })
            .toArray()
        : [],
      events.some((e) => e.actorId)
        ? users
            .find({}, { projection: { _id: 1, id: 1, name: 1, email: 1 } })
            .toArray()
        : [],
    ]);

    const titlesByResource = new Map(
      catalogRows.map((c) => [c.resourceId, c.title]),
    );
    const actorNames = new Map(
      userRows.map((u) => [getCanonicalUserId(u), u.name || u.email]),
    );

    return response(
      events.map((event) => ({
        id: event.id,
        resourceId: event.resourceId,
        resourceTitle: titlesByResource.get(event.resourceId) ?? 'Resource',
        action: event.eventType,
        moderatorName: event.actorId
          ? actorNames.get(event.actorId) ?? 'Former account'
          : 'Guest',
        timestamp: event.createdAt.toISOString(),
        reason: event.comment ?? undefined,
      })),
    );
  } catch (error) {
    console.error('Moderation event lookup failed.', error);
    return response(
      { error: 'Moderation history is temporarily unavailable.' },
      503,
    );
  }
}
