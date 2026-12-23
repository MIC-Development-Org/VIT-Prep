import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCanonicalUserId, getCollections } from '@/db/client';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import {
  canPerformResourceOperation,
  type RequesterIdentity,
} from '@/lib/resource-access';
import { isResourceId } from '@/lib/resource-url';

type RouteContext = {
  params: Promise<{ resourceId: string }>;
};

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

async function getReviewContext(resourceId: string, userId: string) {
  const { resourceFiles, resourceReviewAssignments } = await getCollections();
  const resource = await resourceFiles.findOne({ id: resourceId });
  if (!resource) return { resource: null, activeReviewer: false };

  const assignment = await resourceReviewAssignments.findOne(
    {
      resourceId,
      reviewerId: userId,
      assignmentStatus: 'ACTIVE',
      resourceVersion: resource.currentVersion,
    },
    { projection: { id: 1 } },
  );
  return { resource, activeReviewer: Boolean(assignment) };
}

export async function GET(request: Request, context: RouteContext) {
  let identity: RequesterIdentity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Resource review identity lookup failed.', error);
    return response({ error: 'Review history is temporarily unavailable.' }, 503);
  }
  if (identity.kind !== 'user') {
    return response({ error: 'Authentication required.' }, 401);
  }
  const { resourceId } = await context.params;
  if (!isResourceId(resourceId)) {
    return response({ error: 'Resource not found.' }, 404);
  }

  try {
    const { resource, activeReviewer } = await getReviewContext(
      resourceId,
      identity.id,
    );
    if (
      !resource ||
      !canPerformResourceOperation(resource, identity, 'VR', {
        activeReviewer,
      })
    ) {
      return response({ error: 'Resource not found.' }, 404);
    }

    const { resourceReviewEvents, users } = await getCollections();
    const events = await resourceReviewEvents
      .find({ resourceId })
      .sort({ createdAt: 1 })
      .toArray();

    const userRows =
      events.some((e) => e.actorId || e.targetUserId)
        ? await users
            .find({}, { projection: { _id: 1, id: 1, name: 1, email: 1 } })
            .toArray()
        : [];
    const nameById = new Map(
      userRows.map((u) => [getCanonicalUserId(u), u.name || u.email]),
    );
    return response(
      events.map((event) => ({
        id: event.id,
        eventType: event.eventType,
        actorName: event.actorId ? nameById.get(event.actorId) ?? null : null,
        targetUserName: event.targetUserId
          ? nameById.get(event.targetUserId) ?? null
          : null,
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        resourceVersion: event.resourceVersion,
        comment: event.comment,
        createdAt: event.createdAt.toISOString(),
      })),
    );
  } catch (error) {
    console.error('Resource review history lookup failed.', error);
    return response({ error: 'Review history is temporarily unavailable.' }, 503);
  }
}

export async function POST(request: Request, context: RouteContext) {
  let identity: RequesterIdentity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Resource review identity lookup failed.', error);
    return response(
      { error: 'Review comments are temporarily unavailable.' },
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
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return response({ error: 'Invalid review comment.' }, 400);
  }
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== 1 ||
    !('comment' in value) ||
    typeof value.comment !== 'string' ||
    value.comment.trim().length === 0 ||
    value.comment.trim().length > 4000
  ) {
    return response({ error: 'Invalid review comment.' }, 400);
  }
  const comment = value.comment.trim();

  try {
    const { resourceFiles, resourceReviewAssignments, resourceReviewEvents } =
      await getCollections();

    const resource = await resourceFiles.findOne({ id: resourceId });
    if (!resource) {
      return response(
        { error: 'Resource not found or commenting is not permitted.' },
        404,
      );
    }

    const assignment = await resourceReviewAssignments.findOne(
      {
        resourceId,
        reviewerId: identity.id,
        resourceVersion: resource.currentVersion,
        assignmentStatus: 'ACTIVE',
      },
      { projection: { id: 1 } },
    );
    if (
      !canPerformResourceOperation(resource, identity, 'CM', {
        activeReviewer: Boolean(assignment),
      })
    ) {
      return response(
        { error: 'Resource not found or commenting is not permitted.' },
        404,
      );
    }

    await resourceReviewEvents.insertOne({
      id: randomUUID(),
      resourceId,
      assignmentId: assignment?.id ?? null,
      actorId: identity.id,
      targetUserId: null,
      eventType: 'COMMENTED',
      fromStatus: resource.status,
      toStatus: resource.status,
      resourceVersion: resource.currentVersion,
      comment,
      createdAt: new Date(),
    });

    return response({ created: true }, 201);
  } catch (error) {
    console.error('Resource review comment failed.', error);
    return response(
      { error: 'Review comment is temporarily unavailable.' },
      503,
    );
  }
}
