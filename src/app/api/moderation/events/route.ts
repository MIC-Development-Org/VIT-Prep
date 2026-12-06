import { desc, eq, inArray } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import {
  resourceCatalog,
  resourceReviewEvents,
  users,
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
    if (
      identity.kind !== 'user' ||
      (identity.role !== 'moderator' && identity.role !== 'admin')
    ) {
      return response({ error: 'Moderation permission required.' }, 403);
    }

    const events = await getDb()
      .select({
        id: resourceReviewEvents.id,
        resourceId: resourceReviewEvents.resourceId,
        actorId: resourceReviewEvents.actorId,
        eventType: resourceReviewEvents.eventType,
        comment: resourceReviewEvents.comment,
        createdAt: resourceReviewEvents.createdAt,
        resourceTitle: resourceCatalog.title,
      })
      .from(resourceReviewEvents)
      .innerJoin(
        resourceCatalog,
        eq(resourceReviewEvents.resourceId, resourceCatalog.resourceId),
      )
      .orderBy(desc(resourceReviewEvents.createdAt))
      .limit(200);
    const actorIds = [
      ...new Set(
        events.flatMap((event) => (event.actorId ? [event.actorId] : [])),
      ),
    ];
    const actors =
      actorIds.length > 0
        ? await getDb()
            .select({ id: users.id, name: users.name, email: users.email })
            .from(users)
            .where(inArray(users.id, actorIds))
        : [];
    const actorNames = new Map(
      actors.map((actor) => [actor.id, actor.name || actor.email]),
    );

    return response(
      events.map((event) => ({
        id: event.id,
        resourceId: event.resourceId,
        resourceTitle: event.resourceTitle,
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
    return response({ error: 'Moderation history is temporarily unavailable.' }, 503);
  }
}
