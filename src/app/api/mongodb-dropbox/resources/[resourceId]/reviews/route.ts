import { connection, NextResponse } from 'next/server';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { getSecondaryDb } from '@/lib/secondary-backends';
import { isResourceId } from '@/lib/resource-url';

type RouteContext = { params: Promise<{ resourceId: string }> };

export async function GET(request: Request, context: RouteContext) {
  await connection();
  let identity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Secondary review history identity lookup failed.', error);
    return NextResponse.json(
      { error: 'Authentication is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
  if (identity.kind !== 'user') {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
  const { resourceId } = await context.params;
  if (!isResourceId(resourceId)) {
    return NextResponse.json(
      { error: 'Resource not found.' },
      { status: 404, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
  try {
    const db = await getSecondaryDb();
    const events = await db
      .collection('reviewEvents')
      .find({ resourceId: resourceId.toLowerCase(), source: 'mongodb-dropbox' })
      .sort({ createdAt: -1 })
      .toArray();
    return NextResponse.json(
      events.map((event) => ({
        id: event.id,
        eventType: event.eventType,
        actorName: null,
        targetUserName: null,
        fromStatus: event.fromStatus ?? null,
        toStatus: event.toStatus ?? null,
        resourceVersion: event.resourceVersion,
        comment: event.comment ?? null,
        createdAt: event.createdAt,
      })),
      { status: 200, headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    console.error('MongoDB review history lookup failed.', error);
    return NextResponse.json(
      { error: 'Review history is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
}
