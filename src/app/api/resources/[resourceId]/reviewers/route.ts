import { and, eq, sql } from 'drizzle-orm';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type { PostgresJsTransaction } from 'drizzle-orm/postgres-js';
import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import * as schema from '@/db/schema';
import {
  resourceFiles,
  resourceReviewAssignments,
  resourceReviewEvents,
  users,
} from '@/db/schema';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { canPerformResourceOperation } from '@/lib/resource-access';
import type { RequesterIdentity } from '@/lib/resource-access';
import { isResourceId } from '@/lib/resource-url';

type RouteContext = {
  params: Promise<{ resourceId: string }>;
};
type ReviewTransaction = PostgresJsTransaction<
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;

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

async function findUserByEmail(
  transaction: ReviewTransaction,
  email: string,
) {
  const [user] = await transaction
    .select({
      id: users.id,
      role: users.role,
      disabled: users.disabled,
    })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);
  return user;
}

async function findUserById(transaction: ReviewTransaction, userId: string) {
  const [user] = await transaction
    .select({
      id: users.id,
      role: users.role,
      disabled: users.disabled,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user;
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
    const [resource] = await getDb()
      .select()
      .from(resourceFiles)
      .where(eq(resourceFiles.id, resourceId))
      .limit(1);
    if (!resource) return response({ error: 'Resource not found.' }, 404);

    const [active] = await getDb()
      .select({
        id: resourceReviewAssignments.id,
        reviewerId: resourceReviewAssignments.reviewerId,
        source: resourceReviewAssignments.source,
        resourceVersion: resourceReviewAssignments.resourceVersion,
      })
      .from(resourceReviewAssignments)
      .where(
        and(
          eq(resourceReviewAssignments.resourceId, resourceId),
          eq(resourceReviewAssignments.assignmentStatus, 'ACTIVE'),
        ),
      )
      .limit(1);
    const canInspect = canPerformResourceOperation(
      resource,
      identity,
      'VM',
      {
        activeReviewer:
          active?.reviewerId === identity.id &&
          active?.resourceVersion === resource.currentVersion,
      },
    );
    if (!canInspect) {
      return response({ error: 'Resource not found.' }, 404);
    }

    const canManage = isModerator(identity.role);
    const [ownInvitation] = await getDb()
      .select({
        id: resourceReviewAssignments.id,
        source: resourceReviewAssignments.source,
        invitationStatus: resourceReviewAssignments.invitationStatus,
        createdAt: resourceReviewAssignments.createdAt,
      })
      .from(resourceReviewAssignments)
      .where(
        and(
          eq(resourceReviewAssignments.resourceId, resourceId),
          eq(resourceReviewAssignments.reviewerId, identity.id),
          eq(resourceReviewAssignments.invitationStatus, 'PENDING'),
          eq(resourceReviewAssignments.assignmentStatus, 'CLOSED'),
        ),
      )
      .limit(1);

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
      invitation: ownInvitation ?? null,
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
    const result = await getDb().transaction(async (transaction) => {
      const [resource] = await transaction
        .select()
        .from(resourceFiles)
        .where(eq(resourceFiles.id, resourceId))
        .for('update')
        .limit(1);
      if (!resource || resource.status !== 'PND' || resource.deletedAt) {
        return { error: 'Resource not found.', status: 404 };
      }

      const [active] = await transaction
        .select()
        .from(resourceReviewAssignments)
        .where(
          and(
            eq(resourceReviewAssignments.resourceId, resourceId),
            eq(resourceReviewAssignments.assignmentStatus, 'ACTIVE'),
          ),
        )
        .limit(1);

      if (action === 'claim') {
        if (
          !isModerator(identity.role) ||
          resource.uploaderId === identity.id ||
          active ||
          !canPerformResourceOperation(resource, identity, 'CL')
        ) {
          return { error: 'Review claim is not permitted.', status: 403 };
        }
        const [created] = await transaction
          .insert(resourceReviewAssignments)
          .values({
            resourceId,
            reviewerId: identity.id,
            assignedById: identity.id,
            source: 'SELF_CLAIM',
            invitationStatus: 'NONE',
            assignmentStatus: 'ACTIVE',
            resourceVersion: resource.currentVersion,
          })
          .returning({ id: resourceReviewAssignments.id });
        await transaction.insert(resourceReviewEvents).values({
          resourceId,
          assignmentId: created.id,
          actorId: identity.id,
          targetUserId: identity.id,
          eventType: 'CLAIMED',
          fromStatus: resource.status,
          toStatus: resource.status,
          resourceVersion: resource.currentVersion,
        });
        return { value: { id: created.id, status: 'ACTIVE' }, status: 201 };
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
          return { error: 'Reviewer assignment is not permitted.', status: 403 };
        }
        const candidate = await findUserByEmail(transaction, email!);
        if (
          !candidate ||
          candidate.disabled ||
          candidate.id === resource.uploaderId ||
          (ownerRequest
            ? !['student', 'contributor'].includes(candidate.role)
            : !isModerator(candidate.role) &&
              !['student', 'contributor'].includes(candidate.role))
        ) {
          return { error: 'Reviewer cannot be assigned.', status: 400 };
        }

        if (action === 'reassign' && active) {
          await transaction
            .update(resourceReviewAssignments)
            .set({
              assignmentStatus: 'REVOKED',
              invitationStatus: 'REVOKED',
              closedAt: new Date(),
            })
            .where(eq(resourceReviewAssignments.id, active.id));
          await transaction.insert(resourceReviewEvents).values({
            resourceId,
            assignmentId: active.id,
            actorId: identity.id,
            targetUserId: active.reviewerId,
            eventType: 'REASSIGNED',
            fromStatus: resource.status,
            toStatus: resource.status,
            resourceVersion: resource.currentVersion,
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
        const [created] = await transaction
          .insert(resourceReviewAssignments)
          .values({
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
          })
          .returning({ id: resourceReviewAssignments.id });
        await transaction.insert(resourceReviewEvents).values({
          resourceId,
          assignmentId: created.id,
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
        });
        return {
          value: { id: created.id, status: invitationStatus },
          status: 201,
        };
      }

      const [assignment] = await transaction
        .select()
        .from(resourceReviewAssignments)
        .where(
          and(
            eq(resourceReviewAssignments.id, assignmentId!),
            eq(resourceReviewAssignments.resourceId, resourceId),
          ),
        )
        .for('update')
        .limit(1);
      if (!assignment) {
        return { error: 'Reviewer assignment not found.', status: 404 };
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
          return { error: 'Reviewer request cannot be approved.', status: 403 };
        }
        const candidate = await findUserById(transaction, assignment.reviewerId);
        if (
          !candidate ||
          candidate.disabled ||
          !['student', 'contributor'].includes(candidate.role)
        ) {
          return { error: 'Reviewer cannot be assigned.', status: 400 };
        }
        await transaction
          .update(resourceReviewAssignments)
          .set({
            source: 'INVITATION',
            invitationStatus: 'PENDING',
            assignedById: identity.id,
            invitedAt: new Date(),
          })
          .where(eq(resourceReviewAssignments.id, assignment.id));
        await transaction.insert(resourceReviewEvents).values({
          resourceId,
          assignmentId: assignment.id,
          actorId: identity.id,
          targetUserId: assignment.reviewerId,
          eventType: 'INVITED',
          fromStatus: resource.status,
          toStatus: resource.status,
          resourceVersion: resource.currentVersion,
        });
        return { value: { id: assignment.id, status: 'PENDING' }, status: 200 };
      }

      if (action === 'accept' || action === 'decline') {
        if (
          assignment.reviewerId !== identity.id ||
          assignment.invitationStatus !== 'PENDING' ||
          assignment.assignmentStatus !== 'CLOSED' ||
          assignment.resourceVersion !== resource.currentVersion
        ) {
          return { error: 'Reviewer invitation is no longer active.', status: 404 };
        }
        if (action === 'accept' && active) {
          return { error: 'Another reviewer is already assigned.', status: 409 };
        }
        const accepted = action === 'accept';
        await transaction
          .update(resourceReviewAssignments)
          .set({
            invitationStatus: accepted ? 'ACCEPTED' : 'DECLINED',
            assignmentStatus: accepted ? 'ACTIVE' : 'DECLINED',
            acceptedAt: accepted ? new Date() : null,
            closedAt: accepted ? null : new Date(),
          })
          .where(eq(resourceReviewAssignments.id, assignment.id));
        await transaction.insert(resourceReviewEvents).values({
          resourceId,
          assignmentId: assignment.id,
          actorId: identity.id,
          targetUserId: identity.id,
          eventType: accepted ? 'ACCEPTED' : 'DECLINED',
          fromStatus: resource.status,
          toStatus: resource.status,
          resourceVersion: resource.currentVersion,
        });
        return {
          value: { id: assignment.id, status: accepted ? 'ACTIVE' : 'DECLINED' },
          status: 200,
        };
      }

      if (action === 'revoke') {
        if (!isModerator(identity.role) || assignment.assignmentStatus !== 'ACTIVE') {
          return { error: 'Reviewer revocation is not permitted.', status: 403 };
        }
        await transaction
          .update(resourceReviewAssignments)
          .set({
            assignmentStatus: 'REVOKED',
            invitationStatus: 'REVOKED',
            closedAt: new Date(),
          })
          .where(eq(resourceReviewAssignments.id, assignment.id));
        await transaction.insert(resourceReviewEvents).values({
          resourceId,
          assignmentId: assignment.id,
          actorId: identity.id,
          targetUserId: assignment.reviewerId,
          eventType: 'REVOKED',
          fromStatus: resource.status,
          toStatus: resource.status,
          resourceVersion: resource.currentVersion,
        });
        return { value: { id: assignment.id, status: 'REVOKED' }, status: 200 };
      }

      return { error: 'Invalid reviewer request.', status: 400 };
    });

    return result.error
      ? response({ error: result.error }, result.status)
      : response(result.value, result.status);
  } catch (error) {
    console.error('Resource reviewer workflow failed.', error);
    return response(
      { error: 'Reviewer workflow is temporarily unavailable.' },
      503,
    );
  }
}
