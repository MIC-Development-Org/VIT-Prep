import { connection, NextResponse } from 'next/server';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { getSecondaryDb, getSecondaryDropbox } from '@/lib/secondary-backends';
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

export async function DELETE(request: Request, context: RouteContext) {
  await connection();
  let identity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Secondary draft deletion identity lookup failed.', error);
    return response(
      { error: 'Draft deletion is temporarily unavailable.' },
      503,
    );
  }
  if (identity.kind !== 'user') {
    return response({ error: 'Authentication required.' }, 401);
  }

  const { resourceId } = await context.params;
  if (!isResourceId(resourceId)) {
    return response({ error: 'Resource not found.' }, 404);
  }

  try {
    const db = await getSecondaryDb();
    const collection = db.collection<SecondaryResourceRecord>('resources');
    const record = await collection.findOne({
      _id: resourceId.toLowerCase(),
    });
    if (!record) return response({ error: 'Resource not found.' }, 404);
    if (record.uploaderId !== identity.id) {
      return response(
        { error: 'Only the draft owner can delete this file.' },
        403,
      );
    }

    const alreadyDeleting =
      record.status === 'DEL' && record.deletedAt !== null;
    if (!alreadyDeleting && record.status !== 'DFT') {
      return response({ error: 'Only drafts can be deleted.' }, 409);
    }

    if (!alreadyDeleting) {
      const deletedAt = new Date().toISOString();
      const result = await collection.updateOne(
        {
          _id: record._id,
          uploaderId: identity.id,
          status: 'DFT',
          currentVersion: record.currentVersion,
          deletedAt: null,
        },
        {
          $set: {
            status: 'DEL',
            visibility: 'UNP',
            deletedAt,
            updatedAt: deletedAt,
          },
        },
      );
      if (result.modifiedCount !== 1) {
        return response(
          { error: 'Draft changed before it could be deleted; refresh and try again.' },
          409,
        );
      }
      await db.collection('reviewEvents').insertOne({
        id: randomEventId(),
        resourceId: record._id,
        source: 'mongodb-dropbox',
        actorId: identity.id,
        eventType: 'DELETED',
        fromStatus: 'DFT',
        toStatus: 'DEL',
        comment: null,
        resourceVersion: record.currentVersion,
        createdAt: deletedAt,
      });
    }

    try {
      await getSecondaryDropbox().filesDeleteV2({ path: record.dropboxPath });
    } catch (error) {
      if (!isDropboxPathNotFound(error)) throw error;
    }
    return response({ id: record._id, deleted: true }, 200);
  } catch (error) {
    console.error('Secondary draft deletion or Dropbox cleanup failed.', error);
    return response(
      { error: 'Draft deletion is incomplete; retry it to finish file cleanup.' },
      503,
    );
  }
}

function randomEventId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function isDropboxPathNotFound(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as {
    status?: unknown;
    error?: unknown;
    error_summary?: unknown;
  };
  if (candidate.status !== 409) return false;
  if (
    typeof candidate.error_summary === 'string' &&
    candidate.error_summary.includes('path/not_found')
  ) {
    return true;
  }
  if (!candidate.error || typeof candidate.error !== 'object') return false;
  const details = candidate.error as {
    path?: { '.tag'?: unknown };
    error?: { path?: { '.tag'?: unknown } };
  };
  return (
    details.path?.['.tag'] === 'not_found' ||
    details.error?.path?.['.tag'] === 'not_found'
  );
}
