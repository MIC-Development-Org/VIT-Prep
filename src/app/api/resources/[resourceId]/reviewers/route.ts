import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  escapeRegex,
  getCanonicalUserId,
  getCollections,
  userIdFilter,
} from '@/db/client';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { canPerformResourceOperation } from '@/lib/resource-access';
import type { RequesterIdentity } from '@/lib/resource-access';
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

function objectBody(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isModerator(role: string) {
  return role === 'moderator' || role === 'admin';
}

async function findUserByEmail(email: string) {
  const { users } = await getCollections();
  const user = await users.findOne(
    { email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' } },
    { projection: { _id: 1, id: 1, role: 1, disabled: 1 } },
  );
  if (!user) return null;
  return {
    id: getCanonicalUserId(user),
    role: user.role ?? 'student',
    disabled: Boolean(user.disabled),
  };
}

async function findUserById(userId: string) {
  const { users } = await getCollections();
  const user = await users.findOne(userIdFilter(userId), {
    projection: { _id: 1, id: 1, role: 1, disabled: 1 },
  });
  if (!user) return null;
  return {
    id: getCanonicalUserId(user),
    role: user.role ?? 'student',
    disabled: Boolean(user.disabled),
  };
}

export async function GET(request: Request, context: RouteContext) {
  let identity: RequesterIdentity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Resource reviewer identity lookup failed.', error);
    return response({ error: 'Reviewer data is temporarily unavailable.' }, 503);
  }
  if (identity.kind !== 'user') {
    return response({ error: 'Authentication required.' }, 401);
  }
  const { resourceId } = await context.params;
  if (!isResourceId(resourceId)) {
    return response({ error: 'Resource not found.' }, 404);
  }

  try {
    const { resourceFiles, resourceReviewAssignments } = await getCollections();
    const resource = await resourceFiles.findOne({ id: resourceId });
    if (!resource) return response({ error: 'Resource not found.' }, 404);

    const active = await resourceReviewAssignments.findOne({
      resourceId,
      assignmentStatus: 'ACTIVE',
    });
    const canInspect = canPerformResourceOperation(resource, identity, 'VM', {
      activeReviewer:
        active?.reviewerId === identity.id &&
        active?.resourceVersion === resource.currentVersion,
    });
    if (!canInspect) {
      return response({ error: 'Resource not found.' }, 404);
    }

    const canManage = isModerator(identity.role);
    const ownInvitation = await resourceReviewAssignments.findOne(
      {
        resourceId,
        reviewerId: identity.id,
        invitationStatus: 'PENDING',
        assignmentStatus: 'CLOSED',
      },
      {
        projection: {
          id: 1,
          source: 1,
          invitationStatus: 1,
          createdAt: 1,
        },
      },
    );

    return response({
      activeReviewer: canManage
        ? active
          ? {
              userId: active.reviewerId,
              source: active.source,
              resourceVersion: active.resourceVersion,
            }
          : null
        : active?.reviewerId === identity.id
          ? { source: active.source, resourceVersion: active.resourceVersion }
          : null,
      invitation: ownInvitation
        ? {
            id: ownInvitation.id,
            source: ownInvitation.source,
            invitationStatus: ownInvitation.invitationStatus,
            createdAt: ownInvitation.createdAt,
          }
        : null,
      canManage,
    });
  } catch (error) {
    console.error('Resource reviewer lookup failed.', error);
    return response({ error: 'Reviewer data is temporarily unavailable.' }, 503);
  }
}

export async function POST(request: Request, context: RouteContext) {
  let identity: RequesterIdentity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Resource reviewer identity lookup failed.', error);
    return response(
      { error: 'Reviewer workflow is temporarily unavailable.' },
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

  let input: Record<string, unknown> | null;
  try {
    input = objectBody(await request.json());
  } catch {
    input = null;
  }
  if (!input || typeof input.action !== 'string') {
    return response({ error: 'Invalid reviewer request.' }, 400);
  }
  const { action } = input;
  const allowedFields =
    action === 'claim'
      ? ['action']
      : action === 'assign' || action === 'request'
        ? ['action', 'email']
        : action === 'reassign'
          ? ['action', 'email']
          : action === 'approve-request' ||
              action === 'accept' ||
              action === 'decline' ||
              action === 'revoke'
            ? ['action', 'assignmentId']
            : [];
  if (
    allowedFields.length === 0 ||
    Object.keys(input).some((key) => !allowedFields.includes(key))
  ) {
    return response({ error: 'Invalid reviewer request.' }, 400);
  }

  const email =
    typeof input.email === 'string'
      ? input.email.trim().toLowerCase()
      : null;
  if (
    ['assign', 'request', 'reassign'].includes(action) &&
    (!email || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  ) {
    return response({ error: 'A valid institutional email is required.' }, 400);
  }
  const assignmentId =
    typeof input.assignmentId === 'string' &&
    isResourceId(input.assignmentId)
      ? input.assignmentId
      : null;
  if (
    ['approve-request', 'accept', 'decline', 'revoke'].includes(action) &&
    !assignmentId
  ) {
    return response({ error: 'Reviewer assignment not found.' }, 404);
  }

  try {
    const { resourceFiles, resourceReviewAssignments, resourceReviewEvents } =
      await getCollections();

    const resource = await resourceFiles.findOne({ id: resourceId });
    if (!resource || resource.status !== 'PND' || resource.deletedAt) {
      return response({ error: 'Resource not found.' }, 404);
    }

    const active = await resourceReviewAssignments.findOne({
      resourceId,
      assignmentStatus: 'ACTIVE',
    });

    if (action === 'claim') {
      if (
        !isModerator(identity.role) ||
        resource.uploaderId === identity.id ||
        active ||
        !canPerformResourceOperation(resource, identity, 'CL')
      ) {
        return response({ error: 'Review claim is not permitted.' }, 403);
      }
      const createdId = randomUUID();
      await resourceReviewAssignments.insertOne({
        id: createdId,
        resourceId,
        reviewerId: identity.id,
        assignedById: identity.id,
        source: 'SELF_CLAIM',
        invitationStatus: 'NONE',
        assignmentStatus: 'ACTIVE',
        resourceVersion: resource.currentVersion,
        invitedAt: null,
        acceptedAt: null,
        closedAt: null,
        createdAt: new Date(),
      });
      await resourceReviewEvents.insertOne({
        id: randomUUID(),
        resourceId,
        assignmentId: createdId,
        actorId: identity.id,
        targetUserId: identity.id,
        eventType: 'CLAIMED',
        fromStatus: resource.status,
        toStatus: resource.status,
        resourceVersion: resource.currentVersion,
        comment: null,
        createdAt: new Date(),
      });
      return response({ id: createdId, status: 'ACTIVE' }, 201);
    }

    if (action === 'assign' || action === 'request' || action === 'reassign') {
      const ownerRequest = action === 'request';
      const canAssign = isModerator(identity.role);
      if (
        resource.status !== 'PND' ||
        (ownerRequest
          ? resource.uploaderId !== identity.id
          : !canAssign) ||
        (action !== 'reassign' && active)
      ) {
        return response({ error: 'Reviewer assignment is not permitted.' }, 403);
      }
      const candidate = await findUserByEmail(email!);
      if (
        !candidate ||
        candidate.disabled ||
        candidate.id === resource.uploaderId ||
        (ownerRequest
          ? !['student', 'contributor'].includes(candidate.role)
          : !isModerator(candidate.role) &&
            !['student', 'contributor'].includes(candidate.role))
      ) {
        return response({ error: 'Reviewer cannot be assigned.' }, 400);
      }

      if (action === 'reassign' && active) {
        await resourceReviewAssignments.updateOne(
          { id: active.id },
          {
            $set: {
              assignmentStatus: 'REVOKED',
              invitationStatus: 'REVOKED',
              closedAt: new Date(),
            },
          },
        );
        await resourceReviewEvents.insertOne({
          id: randomUUID(),
          resourceId,
          assignmentId: active.id,
          actorId: identity.id,
          targetUserId: active.reviewerId,
          eventType: 'REASSIGNED',
          fromStatus: resource.status,
          toStatus: resource.status,
          resourceVersion: resource.currentVersion,
          comment: null,
          createdAt: new Date(),
        });
      }

      const directModeratorAssignment =
        !ownerRequest && isModerator(candidate.role);
      const invitationStatus = ownerRequest
        ? 'REQUESTED'
        : directModeratorAssignment
          ? 'NONE'
          : 'PENDING';
      const assignmentStatus = directModeratorAssignment ? 'ACTIVE' : 'CLOSED';
      const createdId = randomUUID();
      await resourceReviewAssignments.insertOne({
        id: createdId,
        resourceId,
        reviewerId: candidate.id,
        assignedById: identity.id,
        source: ownerRequest
          ? 'OWNER_REQUEST'
          : directModeratorAssignment
            ? 'DIRECT'
            : 'INVITATION',
        invitationStatus,
        assignmentStatus,
        resourceVersion: resource.currentVersion,
        invitedAt: ownerRequest || directModeratorAssignment ? null : new Date(),
        acceptedAt: null,
        closedAt: null,
        createdAt: new Date(),
      });
      await resourceReviewEvents.insertOne({
        id: randomUUID(),
        resourceId,
        assignmentId: createdId,
        actorId: identity.id,
        targetUserId: candidate.id,
        eventType: ownerRequest
          ? 'REQUESTED'
          : directModeratorAssignment
            ? 'ASSIGNED'
            : 'INVITED',
        fromStatus: resource.status,
        toStatus: resource.status,
        resourceVersion: resource.currentVersion,
        comment: null,
        createdAt: new Date(),
      });
      return response({ id: createdId, status: invitationStatus }, 201);
    }

    const assignment = await resourceReviewAssignments.findOne({
      id: assignmentId!,
      resourceId,
    });
    if (!assignment) {
      return response({ error: 'Reviewer assignment not found.' }, 404);
    }

    if (action === 'approve-request') {
      if (
        !isModerator(identity.role) ||
        assignment.source !== 'OWNER_REQUEST' ||
        assignment.invitationStatus !== 'REQUESTED' ||
        assignment.assignmentStatus !== 'CLOSED' ||
        assignment.resourceVersion !== resource.currentVersion ||
        active
      ) {
        return response({ error: 'Reviewer request cannot be approved.' }, 403);
      }
      const candidate = await findUserById(assignment.reviewerId);
      if (
        !candidate ||
        candidate.disabled ||
        !['student', 'contributor'].includes(candidate.role)
      ) {
        return response({ error: 'Reviewer cannot be assigned.' }, 400);
      }
      await resourceReviewAssignments.updateOne(
        { id: assignment.id },
        {
          $set: {
            source: 'INVITATION',
            invitationStatus: 'PENDING',
            assignedById: identity.id,
            invitedAt: new Date(),
          },
        },
      );
      await resourceReviewEvents.insertOne({
        id: randomUUID(),
        resourceId,
        assignmentId: assignment.id,
        actorId: identity.id,
        targetUserId: assignment.reviewerId,
        eventType: 'INVITED',
        fromStatus: resource.status,
        toStatus: resource.status,
        resourceVersion: resource.currentVersion,
        comment: null,
        createdAt: new Date(),
      });
      return response({ id: assignment.id, status: 'PENDING' }, 200);
    }

    if (action === 'accept' || action === 'decline') {
      if (
        assignment.reviewerId !== identity.id ||
        assignment.invitationStatus !== 'PENDING' ||
        assignment.assignmentStatus !== 'CLOSED' ||
        assignment.resourceVersion !== resource.currentVersion
      ) {
        return response({ error: 'Reviewer invitation is no longer active.' }, 404);
      }
      if (action === 'accept' && active) {
        return response({ error: 'Another reviewer is already assigned.' }, 409);
      }
      const accepted = action === 'accept';
      await resourceReviewAssignments.updateOne(
        { id: assignment.id },
        {
          $set: {
            invitationStatus: accepted ? 'ACCEPTED' : 'DECLINED',
            assignmentStatus: accepted ? 'ACTIVE' : 'DECLINED',
            acceptedAt: accepted ? new Date() : null,
            closedAt: accepted ? null : new Date(),
          },
        },
      );
      await resourceReviewEvents.insertOne({
        id: randomUUID(),
        resourceId,
        assignmentId: assignment.id,
        actorId: identity.id,
        targetUserId: identity.id,
        eventType: accepted ? 'ACCEPTED' : 'DECLINED',
        fromStatus: resource.status,
        toStatus: resource.status,
        resourceVersion: resource.currentVersion,
        comment: null,
        createdAt: new Date(),
      });
      return response(
        { id: assignment.id, status: accepted ? 'ACTIVE' : 'DECLINED' },
        200,
      );
    }

    if (action === 'revoke') {
      if (!isModerator(identity.role) || assignment.assignmentStatus !== 'ACTIVE') {
        return response({ error: 'Reviewer revocation is not permitted.' }, 403);
      }
      await resourceReviewAssignments.updateOne(
        { id: assignment.id },
        {
          $set: {
            assignmentStatus: 'REVOKED',
            invitationStatus: 'REVOKED',
            closedAt: new Date(),
          },
        },
      );
      await resourceReviewEvents.insertOne({
        id: randomUUID(),
        resourceId,
        assignmentId: assignment.id,
        actorId: identity.id,
        targetUserId: assignment.reviewerId,
        eventType: 'REVOKED',
        fromStatus: resource.status,
        toStatus: resource.status,
        resourceVersion: resource.currentVersion,
        comment: null,
        createdAt: new Date(),
      });
      return response({ id: assignment.id, status: 'REVOKED' }, 200);
    }

    return response({ error: 'Invalid reviewer request.' }, 400);
  } catch (error) {
    console.error('Resource reviewer workflow failed.', error);
    return response(
      { error: 'Reviewer workflow is temporarily unavailable.' },
      503,
    );
  }
}
