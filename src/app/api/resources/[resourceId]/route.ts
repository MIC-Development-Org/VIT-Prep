import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import {
  resourceCatalog,
  resourceFiles,
  resourceReviewAssignments,
  resourceReviewEvents,
} from '@/db/schema';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import {
  canPerformResourceOperation,
  canTransitionResource,
  type RequesterIdentity,
  type ResourceStatus,
} from '@/lib/resource-access';
import { isResourceId } from '@/lib/resource-url';

type RouteContext = {
  params: Promise<{ resourceId: string }>;
};

const ACTIONS = new Set([
  'submit',
  'approve',
  'reject',
  'request-changes',
  'withdraw',
  'approve-withdrawal',
  'archive',
  'flag',
  'restore',
  'delete',
]);

const NEXT_STATUS: Partial<Record<string, ResourceStatus>> = {
  submit: 'PND',
  approve: 'APR',
  reject: 'REJ',
  'request-changes': 'CHG',
  withdraw: 'WDR',
  'approve-withdrawal': 'WDR',
  archive: 'ARC',
  flag: 'CHG',
  delete: 'DEL',
};

const EVENT_TYPE: Record<string, string> = {
  submit: 'SUBMITTED',
  approve: 'APPROVED',
  reject: 'REJECTED',
  'request-changes': 'CHANGES_REQUESTED',
  withdraw: 'WITHDRAWN',
  'approve-withdrawal': 'WITHDRAWN',
  archive: 'ARCHIVED',
  flag: 'FLAGGED',
  restore: 'RESTORED',
  delete: 'DELETED',
};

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

function parseObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function validateComment(value: unknown, required: boolean) {
  if (value === undefined && !required) return null;
  return typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim().length <= 4000
    ? value.trim()
    : undefined;
}

export async function POST(request: Request, context: RouteContext) {
  let identity: RequesterIdentity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Resource transition identity lookup failed.', error);
    return response({ error: 'Resource transitions are temporarily unavailable.' }, 503);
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
    input = parseObject(await request.json());
  } catch {
    input = null;
  }
  if (!input || Object.keys(input).some((key) => !['action', 'comment'].includes(key))) {
    return response({ error: 'Invalid resource transition.' }, 400);
  }

  const action = input.action;
  if (typeof action !== 'string' || !ACTIONS.has(action)) {
    return response({ error: 'Invalid resource transition.' }, 400);
  }
  const comment = validateComment(
    input.comment,
    action === 'reject' || action === 'request-changes' || action === 'flag',
  );
  if (comment === undefined) {
    return response({ error: 'A review comment is required.' }, 400);
  }

  try {
    const result = await getDb().transaction(async (transaction) => {
      const [resource] = await transaction
        .select()
        .from(resourceFiles)
        .where(eq(resourceFiles.id, resourceId))
        .for('update')
        .limit(1);
      if (!resource) return { error: 'Resource not found.', status: 404 };

      const [assignment] = await transaction
        .select({
          id: resourceReviewAssignments.id,
          reviewerId: resourceReviewAssignments.reviewerId,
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
      const hasActiveAssignment = Boolean(assignment);
      const activeReviewer =
        assignment?.reviewerId === identity.id &&
        assignment.resourceVersion === resource.currentVersion;
      let hasWithdrawalRequest = false;

      if (action === 'withdraw' && resource.status === 'PND') {
        if (
          resource.uploaderId !== identity.id ||
          !canPerformResourceOperation(resource, identity, 'WD', {
            hasActiveAssignment,
          })
        ) {
          if (resource.uploaderId === identity.id && hasActiveAssignment) {
            await transaction.insert(resourceReviewEvents).values({
              resourceId,
              actorId: identity.id,
              eventType: 'WITHDRAWAL_REQUESTED',
              fromStatus: resource.status,
              toStatus: resource.status,
              resourceVersion: resource.currentVersion,
            });
            return { status: 202, value: { requested: true } };
          }
          return { error: 'Resource transition is not permitted.', status: 403 };
        }
      }

      if (action === 'approve-withdrawal') {
        const [requestEvent] = await transaction
          .select({
            id: resourceReviewEvents.id,
            eventType: resourceReviewEvents.eventType,
          })
          .from(resourceReviewEvents)
          .where(
            and(
              eq(resourceReviewEvents.resourceId, resourceId),
              inArray(resourceReviewEvents.eventType, [
                'WITHDRAWAL_REQUESTED',
                'SUBMITTED',
                'RESTORED',
                'WITHDRAWN',
              ]),
            ),
          )
          .orderBy(desc(resourceReviewEvents.createdAt))
          .limit(1);
        if (
          requestEvent?.eventType !== 'WITHDRAWAL_REQUESTED' ||
          !['moderator', 'admin'].includes(identity.role) ||
          resource.uploaderId === identity.id
        ) {
          return { error: 'Resource transition is not permitted.', status: 403 };
        }
        hasWithdrawalRequest = true;
      }

      if (action === 'restore') {
        const restoredStatus: ResourceStatus | null =
          resource.status === 'WDR'
            ? 'DFT'
            : resource.status === 'ARC'
              ? 'APR'
              : null;
        if (
          !restoredStatus ||
          !canTransitionResource(resource, identity, restoredStatus, {
            hasActiveAssignment,
            activeReviewer,
          })
        ) {
          return { error: 'Resource transition is not permitted.', status: 403 };
        }

        const visibility = restoredStatus === 'APR' ? 'PUB' : 'UNP';
        await transaction
          .update(resourceFiles)
          .set({ status: restoredStatus, visibility, deletedAt: null })
          .where(eq(resourceFiles.id, resourceId));
        await transaction.insert(resourceReviewEvents).values({
          resourceId,
          actorId: identity.id,
          eventType: EVENT_TYPE.restore,
          fromStatus: resource.status,
          toStatus: restoredStatus,
          resourceVersion: resource.currentVersion,
          comment,
        });
        return { status: 200, value: { id: resourceId, status: restoredStatus } };
      }

      const nextStatus = NEXT_STATUS[action];
      if (
        !nextStatus ||
        !canTransitionResource(resource, identity, nextStatus, {
          hasActiveAssignment,
          activeReviewer,
          hasWithdrawalRequest,
        })
      ) {
        return { error: 'Resource transition is not permitted.', status: 403 };
      }

      const visibility =
        nextStatus === 'APR' || nextStatus === 'ARC' ? 'PUB' : 'UNP';
      await transaction
        .update(resourceFiles)
        .set({
          status: nextStatus,
          visibility,
          ...(nextStatus === 'DEL' ? { deletedAt: new Date() } : {}),
        })
        .where(eq(resourceFiles.id, resourceId));

      if (resource.status === 'PND' && nextStatus !== 'PND') {
        const outstandingAssignments = await transaction
          .select({
            id: resourceReviewAssignments.id,
            reviewerId: resourceReviewAssignments.reviewerId,
            assignmentStatus: resourceReviewAssignments.assignmentStatus,
            invitationStatus: resourceReviewAssignments.invitationStatus,
          })
          .from(resourceReviewAssignments)
          .where(
            and(
              eq(resourceReviewAssignments.resourceId, resourceId),
              or(
                eq(resourceReviewAssignments.assignmentStatus, 'ACTIVE'),
                eq(resourceReviewAssignments.invitationStatus, 'PENDING'),
                eq(resourceReviewAssignments.invitationStatus, 'REQUESTED'),
              ),
            ),
          );
        for (const outstanding of outstandingAssignments) {
          const awaitingResponse = ['PENDING', 'REQUESTED'].includes(
            outstanding.invitationStatus,
          );
          await transaction
            .update(resourceReviewAssignments)
            .set({
              assignmentStatus: awaitingResponse ? 'REVOKED' : 'CLOSED',
              ...(awaitingResponse
                ? { invitationStatus: 'REVOKED' }
                : {}),
              closedAt: new Date(),
            })
            .where(eq(resourceReviewAssignments.id, outstanding.id));
          if (awaitingResponse) {
            await transaction.insert(resourceReviewEvents).values({
              resourceId,
              assignmentId: outstanding.id,
              actorId: identity.id,
              targetUserId: outstanding.reviewerId,
              eventType: 'REVOKED',
              fromStatus: resource.status,
              toStatus: nextStatus,
              resourceVersion: resource.currentVersion,
            });
          }
        }
      }

      await transaction.insert(resourceReviewEvents).values({
        resourceId,
        assignmentId: assignment?.id,
        actorId: identity.id,
        eventType: EVENT_TYPE[action],
        fromStatus: resource.status,
        toStatus: nextStatus,
        resourceVersion: resource.currentVersion,
        comment,
      });
      return { status: 200, value: { id: resourceId, status: nextStatus } };
    });

    return result.error
      ? response({ error: result.error }, result.status)
      : response(result.value, result.status);
  } catch (error) {
    console.error('Resource transition failed.', error);
    return response({ error: 'Resource transition is temporarily unavailable.' }, 503);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  let identity: RequesterIdentity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Resource edit identity lookup failed.', error);
    return response({ error: 'Resource editing is temporarily unavailable.' }, 503);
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
    input = parseObject(await request.json());
  } catch {
    input = null;
  }
  if (!input || Object.keys(input).length === 0) {
    return response({ error: 'Invalid resource metadata.' }, 400);
  }

  const allowedFields = new Set([
    'title',
    'description',
    'subjectId',
    'subjectCode',
    'subjectName',
    'moduleNumber',
    'resourceType',
    'academicYear',
    'slot',
  ]);
  if (Object.keys(input).some((key) => !allowedFields.has(key))) {
    return response({ error: 'Invalid resource metadata.' }, 400);
  }

  const catalogChanges: Record<string, string | number | null> = {};
  const stringLimits: Record<string, number> = {
    title: 255,
    description: 4000,
    subjectId: 80,
    subjectCode: 32,
    subjectName: 255,
    resourceType: 32,
    academicYear: 120,
    slot: 80,
  };
  for (const [key, value] of Object.entries(input)) {
    if (key === 'moduleNumber') {
      if (
        typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < 1 ||
        value > 5
      ) {
        return response({ error: 'Invalid resource metadata.' }, 400);
      }
      catalogChanges[key] = value;
      continue;
    }
    if (typeof value !== 'string' || value.length > stringLimits[key]) {
      return response({ error: 'Invalid resource metadata.' }, 400);
    }
    if (key === 'resourceType' && !['Notes', 'PPT', 'Tutorial Sheet', 'PYQ'].includes(value)) {
      return response({ error: 'Invalid resource metadata.' }, 400);
    }
    catalogChanges[key] =
      (key === 'description' || key === 'academicYear' || key === 'slot') &&
      value.trim() === ''
        ? null
        : value.trim();
  }

  try {
    const result = await getDb().transaction(async (transaction) => {
      const [resource] = await transaction
        .select()
        .from(resourceFiles)
        .where(eq(resourceFiles.id, resourceId))
        .for('update')
        .limit(1);
      if (
        !resource ||
        !canPerformResourceOperation(resource, identity, 'ED')
      ) {
        return false;
      }

      await transaction
        .update(resourceCatalog)
        .set(catalogChanges)
        .where(eq(resourceCatalog.resourceId, resourceId));
      await transaction.insert(resourceReviewEvents).values({
        resourceId,
        actorId: identity.id,
        eventType: 'METADATA_EDITED',
        resourceVersion: resource.currentVersion,
      });
      return true;
    });
    return result
      ? response({ id: resourceId, updated: true }, 200)
      : response({ error: 'Resource not found or editing is not permitted.' }, 404);
  } catch (error) {
    console.error('Resource metadata update failed.', error);
    return response({ error: 'Resource update is temporarily unavailable.' }, 503);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  let body: Record<string, unknown> | null = null;
  try {
    body = parseObject(await request.json());
  } catch {
    // DELETE requests may omit a body.
  }
  if (body && Object.keys(body).length > 0) {
    return response({ error: 'Invalid resource deletion request.' }, 400);
  }
  const transitionRequest = new Request(request.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: request.headers.get('cookie') ?? '' },
    body: JSON.stringify({ action: 'delete' }),
  });
  return POST(transitionRequest, context);
}
