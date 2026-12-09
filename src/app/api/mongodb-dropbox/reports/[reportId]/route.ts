import { connection, NextResponse } from 'next/server';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { getSecondaryDb } from '@/lib/secondary-backends';

type RouteContext = { params: Promise<{ reportId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  await connection();
  let identity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Secondary report resolution identity lookup failed.', error);
    return NextResponse.json(
      { error: 'Authentication is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
  if (
    identity.kind !== 'user' ||
    (identity.role !== 'moderator' && identity.role !== 'admin')
  ) {
    return NextResponse.json(
      { error: 'Moderation permission required.' },
      { status: 403, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    input = null;
  }
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    (input as Record<string, unknown>).action !== 'resolve' &&
      (input as Record<string, unknown>).action !== 'flag'
  ) {
    return NextResponse.json(
      { error: 'Invalid report action.' },
      { status: 400, headers: { 'Cache-Control': 'private, no-store' } },
  );
  }
  const action = (input as Record<string, unknown>).action;
  const { reportId } = await context.params;
  try {
    const db = await getSecondaryDb();
    const reports = db.collection('reports');
    const report = await reports.findOne({ id: reportId, source: 'mongodb-dropbox' });
    if (!report) {
      return NextResponse.json(
        { error: 'Report not found.' },
        { status: 404, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }
    await reports.updateOne(
      { id: reportId, status: 'OPEN' },
      {
        $set: {
          status: 'RESOLVED',
          resolved: true,
          resolvedById: identity.id,
          resolvedAt: new Date().toISOString(),
        },
      },
    );
    if (action === 'flag') {
      await db.collection('resources').updateOne(
        { _id: report.resourceId, status: 'APR', visibility: 'PUB' },
        {
          $set: {
            status: 'CHG',
            visibility: 'UNP',
            updatedAt: new Date().toISOString(),
          },
        },
      );
    }
    return NextResponse.json(
      { resolved: true },
      { status: 200, headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    console.error('MongoDB report resolution failed.', error);
    return NextResponse.json(
      { error: 'Report action is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
}
