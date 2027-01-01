import { connection, NextResponse } from 'next/server';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { getSecondaryDb } from '@/lib/secondary-backends';
import { isResourceId } from '@/lib/resource-url';
import type { SecondaryResourceRecord } from '@/lib/secondary-resource-types';

type RouteContext = { params: Promise<{ resourceId: string }> };

function response(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'CDN-Cache-Control': 'no-store',
      'Cloudflare-CDN-Cache-Control': 'no-store',
    },
  });
}

export async function POST(request: Request, context: RouteContext) {
  await connection();
  let identity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Secondary report identity lookup failed.', error);
    return response(
      { error: 'Authentication is temporarily unavailable; MongoDB is required.' },
      503,
    );
  }
  if (identity.kind !== 'user' && identity.kind !== 'guest') {
    return response({ error: 'Authentication required.' }, 401);
  }
  const { resourceId } = await context.params;
  if (!isResourceId(resourceId)) return response({ error: 'Resource not found.' }, 404);

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    input = null;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return response({ error: 'Invalid report.' }, 400);
  }
  const body = input as Record<string, unknown>;
  if (Object.keys(body).some((key) => !['reason', 'notes'].includes(key))) {
    return response({ error: 'Invalid report.' }, 400);
  }
  const reasons = [
    'INCORRECT_CONTENT',
    'DUPLICATE',
    'INAPPROPRIATE',
    'WRONG_TAGGING',
  ];
  if (
    typeof body.reason !== 'string' ||
    !reasons.includes(body.reason) ||
    typeof body.notes !== 'string' ||
    body.notes.trim().length === 0 ||
    body.notes.trim().length > 4000
  ) {
    return response({ error: 'Invalid report.' }, 400);
  }
  const validReason = body.reason as
    | 'INCORRECT_CONTENT'
    | 'DUPLICATE'
    | 'INAPPROPRIATE'
    | 'WRONG_TAGGING';
  if (
    validReason !== 'INCORRECT_CONTENT' &&
    validReason !== 'DUPLICATE' &&
    validReason !== 'INAPPROPRIATE' &&
    validReason !== 'WRONG_TAGGING'
  ) {
    return response({ error: 'Invalid report.' }, 400);
  }

  try {
    const db = await getSecondaryDb();
    const record = await db
      .collection<SecondaryResourceRecord>('resources')
      .findOne({
        _id: resourceId.toLowerCase(),
        deletedAt: null,
        status: { $in: ['APR', 'ARC'] },
        visibility: 'PUB',
      });
    if (!record) return response({ error: 'Resource not found.' }, 404);
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    const now = new Date().toISOString();
    await db.collection('reports').insertOne({
      id,
      source: 'mongodb-dropbox',
      resourceId: record._id,
      resourceTitle: record.title,
      reporterIdentity:
        identity.kind === 'user'
          ? { kind: 'user', id: identity.id }
          : { kind: 'guest', id: identity.id },
      reason: validReason,
      notes: body.notes.trim(),
      status: 'OPEN',
      resolved: false,
      createdAt: now,
    });
    return response({ id, createdAt: now }, 201);
  } catch (error) {
    console.error('MongoDB resource report failed.', error);
    return response({ error: 'Report is temporarily unavailable.' }, 503);
  }
}
