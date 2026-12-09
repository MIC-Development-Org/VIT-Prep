import { connection, NextResponse } from 'next/server';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { getSecondaryDb } from '@/lib/secondary-backends';
import { isResourceId } from '@/lib/resource-url';
import type { SecondaryResourceRecord } from '@/lib/secondary-resource-types';

type RouteContext = { params: Promise<{ resourceId: string }> };
const ACTIONS = new Set([
  'submit',
  'approve',
  'reject',
  'request-changes',
  'withdraw',
  'archive',
  'restore',
  'delete',
]);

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
    console.error('Secondary transition identity lookup failed.', error);
    return response(
      { error: 'Authentication is temporarily unavailable; MongoDB is required.' },
      503,
    );
  }
  if (identity.kind !== 'user') {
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
    return response({ error: 'Invalid resource transition.' }, 400);
  }
  const body = input as Record<string, unknown>;
  if (Object.keys(body).some((key) => !['action', 'comment'].includes(key))) {
    return response({ error: 'Invalid resource transition.' }, 400);
  }
  if (typeof body.action !== 'string' || !ACTIONS.has(body.action)) {
    return response({ error: 'Invalid resource transition.' }, 400);
  }
  const action = body.action;
  const comment =
    typeof body.comment === 'string' && body.comment.trim()
      ? body.comment.trim().slice(0, 4000)
      : null;
  if (
    ['reject', 'request-changes'].includes(action) &&
    (!comment || comment.length === 0)
  ) {
    return response({ error: 'A review comment is required.' }, 400);
  }

  try {
    const db = await getSecondaryDb();
    const collection = db.collection<SecondaryResourceRecord>('resources');
    const record = await collection.findOne({
      _id: resourceId.toLowerCase(),
      deletedAt: null,
    });
    if (!record) return response({ error: 'Resource not found.' }, 404);
    const owner = record.uploaderId === identity.id;
    const moderator =
      identity.role === 'moderator' || identity.role === 'admin';
    const admin = identity.role === 'admin';
    let status = record.status;
    let visibility = record.visibility;
    let moderatorNotes = record.moderatorNotes;
    const nextVersion = record.currentVersion;

    if (action === 'submit') {
      if (!owner && !admin) return response({ error: 'Resource transition is not permitted.' }, 403);
      if (record.status !== 'DFT' && record.status !== 'CHG') {
        return response({ error: 'Resource cannot be submitted in its current state.' }, 409);
      }
      status = 'PND';
    } else if (action === 'approve') {
      if (
        record.status !== 'PND' ||
        owner ||
        (!moderator &&
          record.activeReviewerId !== identity.id)
      ) {
        return response({ error: 'Resource transition is not permitted.' }, 403);
      }
      status = 'APR';
      visibility = 'PUB';
      moderatorNotes = comment || undefined;
    } else if (action === 'reject' || action === 'request-changes') {
      if (
        record.status !== 'PND' ||
        owner ||
        (!moderator &&
          record.activeReviewerId !== identity.id)
      ) {
        return response({ error: 'Resource transition is not permitted.' }, 403);
      }
      status = action === 'reject' ? 'REJ' : 'CHG';
      visibility = 'UNP';
      moderatorNotes = comment || undefined;
    } else if (action === 'withdraw') {
      if (!owner || !['DFT', 'CHG', 'PND'].includes(record.status)) {
        return response({ error: 'Resource transition is not permitted.' }, 403);
      }
      status = 'WDR';
      visibility = 'UNP';
    } else if (action === 'restore') {
      if (!moderator && !admin && !owner) {
        return response({ error: 'Resource transition is not permitted.' }, 403);
      }
      if (record.status === 'WDR') status = 'DFT';
      else if (record.status === 'ARC') status = 'APR';
      else if (record.status === 'DEL') status = 'DFT';
      else return response({ error: 'Resource cannot be restored.' }, 409);
    } else if (action === 'archive') {
      if (!moderator || record.status !== 'APR') {
        return response({ error: 'Resource transition is not permitted.' }, 403);
      }
      status = 'ARC';
      visibility = 'PUB';
    } else if (action === 'delete') {
      if (!owner && !moderator) {
        return response({ error: 'Resource transition is not permitted.' }, 403);
      }
      status = 'DEL';
      visibility = 'UNP';
    }

    await collection.updateOne(
      { _id: record._id, currentVersion: record.currentVersion },
      {
        $set: {
          status,
          visibility,
          moderatorNotes,
          currentVersion: nextVersion,
          updatedAt: new Date().toISOString(),
          activeReviewerId:
            action === 'approve' ||
            action === 'reject' ||
            action === 'request-changes'
              ? undefined
              : record.activeReviewerId,
        },
      },
    );
    await db.collection('reviewEvents').insertOne({
      id: randomEventId(),
      resourceId: record._id,
      source: 'mongodb-dropbox',
      actorId: identity.id,
      eventType: action.toUpperCase(),
      fromStatus: record.status,
      toStatus: status,
      comment,
      resourceVersion: nextVersion,
      createdAt: new Date().toISOString(),
    });
    return response({ status }, 200);
  } catch (error) {
    console.error('MongoDB resource transition failed.', error);
    return response({ error: 'Resource transition is temporarily unavailable.' }, 503);
  }
}

function randomEventId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
