import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCollections } from '@/db/client';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import {
  canPerformResourceOperation,
  canTransitionResource,
  type RequesterIdentity,
  type ResourceStatus,
} from '@/lib/resource-access';
import { isResourceId } from '@/lib/resource-url';
import { deleteObject } from '@/lib/storage';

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
    const { resourceFiles, resourceReviewAssignments, resourceReviewEvents } =
      await getCollections();

    const resource = await resourceFiles.findOne({ id: resourceId });
    if (!resource) return response({ error: 'Resource not found.' }, 404);

    const assignment = await resourceReviewAssignments.findOne({
      resourceId,
      assignmentStatus: 'ACTIVE',
    });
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
          await resourceReviewEvents.insertOne({
            id: randomUUID(),
            resourceId,
            assignmentId: null,
            actorId: identity.id,
            targetUserId: null,
            eventType: 'WITHDRAWAL_REQUESTED',
            fromStatus: resource.status,
            toStatus: resource.status,
            resourceVersion: resource.currentVersion,
            comment: null,
            createdAt: new Date(),
          });
          return response({ requested: true }, 202);
        }
        return response({ error: 'Resource transition is not permitted.' }, 403);
      }
    }

    if (action === 'approve-withdrawal') {
      const [requestEvent] = await resourceReviewEvents
        .find({
          resourceId,
          eventType: {
            $in: ['WITHDRAWAL_REQUESTED', 'SUBMITTED', 'RESTORED', 'WITHDRAWN'],
          },
        })
        .sort({ createdAt: -1 })
        .limit(1)
        .toArray();
      if (
        requestEvent?.eventType !== 'WITHDRAWAL_REQUESTED' ||
        !['moderator', 'admin'].includes(identity.role) ||
        resource.uploaderId === identity.id
      ) {
        return response({ error: 'Resource transition is not permitted.' }, 403);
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
        return response({ error: 'Resource transition is not permitted.' }, 403);
      }

      const visibility = restoredStatus === 'APR' ? 'PUB' : 'UNP';
      await resourceFiles.updateOne(
        { id: resourceId },
        { $set: { status: restoredStatus, visibility, deletedAt: null } },
      );
      await resourceReviewEvents.insertOne({
        id: randomUUID(),
        resourceId,
        assignmentId: null,
        actorId: identity.id,
        targetUserId: null,
        eventType: EVENT_TYPE.restore,
        fromStatus: resource.status,
        toStatus: restoredStatus,
        resourceVersion: resource.currentVersion,
        comment,
        createdAt: new Date(),
      });
      return response({ id: resourceId, status: restoredStatus }, 200);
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
      return response({ error: 'Resource transition is not permitted.' }, 403);
    }

    const visibility =
      nextStatus === 'APR' || nextStatus === 'ARC' ? 'PUB' : 'UNP';
    await resourceFiles.updateOne(
      { id: resourceId },
      {
        $set: {
          status: nextStatus,
          visibility,
          ...(nextStatus === 'DEL' ? { deletedAt: new Date() } : {}),
        },
      },
    );

    if (resource.status === 'PND' && nextStatus !== 'PND') {
      const outstandingAssignments = await resourceReviewAssignments
        .find({
          resourceId,
          $or: [
            { assignmentStatus: 'ACTIVE' },
            { invitationStatus: 'PENDING' },
            { invitationStatus: 'REQUESTED' },
          ],
        })
        .toArray();
      for (const outstanding of outstandingAssignments) {
        const awaitingResponse = ['PENDING', 'REQUESTED'].includes(
          outstanding.invitationStatus,
        );
        await resourceReviewAssignments.updateOne(
          { id: outstanding.id },
          {
            $set: {
              assignmentStatus: awaitingResponse ? 'REVOKED' : 'CLOSED',
              ...(awaitingResponse ? { invitationStatus: 'REVOKED' } : {}),
              closedAt: new Date(),
            },
          },
        );
        if (awaitingResponse) {
          await resourceReviewEvents.insertOne({
            id: randomUUID(),
            resourceId,
            assignmentId: outstanding.id,
            actorId: identity.id,
            targetUserId: outstanding.reviewerId,
            eventType: 'REVOKED',
            fromStatus: resource.status,
            toStatus: nextStatus,
            resourceVersion: resource.currentVersion,
            comment: null,
            createdAt: new Date(),
          });
        }
      }
    }

    await resourceReviewEvents.insertOne({
      id: randomUUID(),
      resourceId,
      assignmentId: assignment?.id ?? null,
      actorId: identity.id,
      targetUserId: null,
      eventType: EVENT_TYPE[action],
      fromStatus: resource.status,
      toStatus: nextStatus,
      resourceVersion: resource.currentVersion,
      comment,
      createdAt: new Date(),
    });
    return response({ id: resourceId, status: nextStatus }, 200);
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
    const { resourceFiles, resourceCatalog, resourceReviewEvents } =
      await getCollections();

    const resource = await resourceFiles.findOne({ id: resourceId });
    if (!resource || !canPerformResourceOperation(resource, identity, 'ED')) {
      return response(
        { error: 'Resource not found or editing is not permitted.' },
        404,
      );
    }

    await resourceCatalog.updateOne({ resourceId }, { $set: catalogChanges });
    await resourceReviewEvents.insertOne({
      id: randomUUID(),
      resourceId,
      assignmentId: null,
      actorId: identity.id,
      targetUserId: null,
      eventType: 'METADATA_EDITED',
      fromStatus: null,
      toStatus: null,
      resourceVersion: resource.currentVersion,
      comment: null,
      createdAt: new Date(),
    });
    return response({ id: resourceId, updated: true }, 200);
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
  let identity: RequesterIdentity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Draft deletion identity lookup failed.', error);
    return response({ error: 'Draft deletion is temporarily unavailable.' }, 503);
  }
  if (identity.kind !== 'user') {
    return response({ error: 'Authentication required.' }, 401);
  }

  const { resourceId } = await context.params;
  if (!isResourceId(resourceId)) {
    return response({ error: 'Resource not found.' }, 404);
  }

  try {
    const {
      resourceFiles,
      resourceFileVersions,
      resourceReviewEvents,
    } = await getCollections();
    const resource = await resourceFiles.findOne({ id: resourceId });
    if (!resource) return response({ error: 'Resource not found.' }, 404);
    if (resource.uploaderId !== identity.id) {
      return response({ error: 'Only the draft owner can delete this file.' }, 403);
    }

    const alreadyDeleting =
      resource.status === 'DEL' && resource.deletedAt !== null;
    if (!alreadyDeleting && resource.status !== 'DFT') {
      return response({ error: 'Only drafts can be deleted.' }, 409);
    }

    if (!alreadyDeleting) {
      const deletedAt = new Date();
      const result = await resourceFiles.updateOne(
        {
          id: resourceId,
          uploaderId: identity.id,
          status: 'DFT',
          currentVersion: resource.currentVersion,
          deletedAt: null,
        },
        { $set: { status: 'DEL', visibility: 'UNP', deletedAt } },
      );
      if (result.modifiedCount !== 1) {
        return response(
          { error: 'Draft changed before it could be deleted; refresh and try again.' },
          409,
        );
      }
      await resourceReviewEvents.insertOne({
        id: randomUUID(),
        resourceId,
        assignmentId: null,
        actorId: identity.id,
        targetUserId: null,
        eventType: 'DELETED',
        fromStatus: 'DFT',
        toStatus: 'DEL',
        resourceVersion: resource.currentVersion,
        comment: null,
        createdAt: deletedAt,
      });
    }

    const versions = await resourceFileVersions
      .find({ resourceId })
      .toArray();
    const objectKeys = new Set([
      resource.objectKey,
      ...versions.map((version) => version.objectKey),
    ]);
    await Promise.all([...objectKeys].map((objectKey) => deleteObject(objectKey)));
    return response({ id: resourceId, deleted: true }, 200);
  } catch (error) {
    console.error('Draft deletion or uploaded-file cleanup failed.', error);
    return response(
      { error: 'Draft deletion is incomplete; retry it to finish file cleanup.' },
      503,
    );
  }
}
