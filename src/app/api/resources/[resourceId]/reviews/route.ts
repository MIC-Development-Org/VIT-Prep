import { and, eq, inArray } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import {
  resourceFiles,
  resourceReviewAssignments,
  resourceReviewEvents,
  users,
} from '@/db/schema';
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
  const [resource] = await getDb()
    .select()
    .from(resourceFiles)
    .where(eq(resourceFiles.id, resourceId))
    .limit(1);
  if (!resource) return { resource: null, activeReviewer: false };

  const [assignment] = await getDb()
    .select({ id: resourceReviewAssignments.id })
    .from(resourceReviewAssignments)
    .where(
      and(
        eq(resourceReviewAssignments.resourceId, resourceId),
        eq(resourceReviewAssignments.reviewerId, userId),
        eq(resourceReviewAssignments.assignmentStatus, 'ACTIVE'),
        eq(
          resourceReviewAssignments.resourceVersion,
          resource.currentVersion,
        ),
      ),
    )
    .limit(1);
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

    const events = await getDb()
      .select({
        id: resourceReviewEvents.id,
        actorId: resourceReviewEvents.actorId,
        targetUserId: resourceReviewEvents.targetUserId,
        eventType: resourceReviewEvents.eventType,
        fromStatus: resourceReviewEvents.fromStatus,
        toStatus: resourceReviewEvents.toStatus,
        resourceVersion: resourceReviewEvents.resourceVersion,
        comment: resourceReviewEvents.comment,
        createdAt: resourceReviewEvents.createdAt,
      })
      .from(resourceReviewEvents)
      .where(eq(resourceReviewEvents.resourceId, resourceId))
      .orderBy(resourceReviewEvents.createdAt);
    const userIds = [
      ...new Set(
        events.flatMap((event) =>
          [event.actorId, event.targetUserId].filter(
            (id): id is string => Boolean(id),
          ),
        ),
      ),
    ];
    const names =
      userIds.length > 0
        ? await getDb()
            .select({ id: users.id, name: users.name, email: users.email })
            .from(users)
            .where(inArray(users.id, userIds))
        : [];
    const nameById = new Map(
      names.map((user) => [user.id, user.name || user.email]),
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
    return response({ error: 'Review comments are temporarily unavailable.' }, 503);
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
    const result = await getDb().transaction(async (transaction) => {
      const [resource] = await transaction
        .select()
        .from(resourceFiles)
        .where(eq(resourceFiles.id, resourceId))
        .for('update')
        .limit(1);
      if (!resource) return false;
      const [assignment] = await transaction
        .select({ id: resourceReviewAssignments.id })
        .from(resourceReviewAssignments)
        .where(
          and(
            eq(resourceReviewAssignments.resourceId, resourceId),
            eq(resourceReviewAssignments.reviewerId, identity.id),
            eq(resourceReviewAssignments.resourceVersion, resource.currentVersion),
            eq(resourceReviewAssignments.assignmentStatus, 'ACTIVE'),
          ),
        )
        .limit(1);
      if (
        !canPerformResourceOperation(resource, identity, 'CM', {
          activeReviewer: Boolean(assignment),
        })
      ) {
        return false;
      }
      await transaction.insert(resourceReviewEvents).values({
        resourceId,
        assignmentId: assignment?.id,
        actorId: identity.id,
        eventType: 'COMMENTED',
        fromStatus: resource.status,
        toStatus: resource.status,
        resourceVersion: resource.currentVersion,
        comment,
      });
      return true;
    });
    return result
      ? response({ created: true }, 201)
      : response({ error: 'Resource not found or commenting is not permitted.' }, 404);
  } catch (error) {
    console.error('Resource review comment failed.', error);
    return response({ error: 'Review comment is temporarily unavailable.' }, 503);
  }
}
