import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCollections } from '@/db/client';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import {
  canPerformResourceOperation,
  type RequesterIdentity,
} from '@/lib/resource-access';
import { isResourceId } from '@/lib/resource-url';

type RouteContext = {
  params: Promise<{ reportId: string }>;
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

export async function PATCH(request: Request, context: RouteContext) {
  let identity: RequesterIdentity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Report resolution identity lookup failed.', error);
    return response({ error: 'Moderation is temporarily unavailable.' }, 503);
  }
  if (
    identity.kind !== 'user' ||
    (identity.role !== 'moderator' && identity.role !== 'admin')
  ) {
    return response({ error: 'Moderation permission required.' }, 403);
  }

  const { reportId } = await context.params;
  if (!isResourceId(reportId)) {
    return response({ error: 'Report not found.' }, 404);
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return response({ error: 'Invalid report action.' }, 400);
  }
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).length !== 1 ||
    !('action' in input) ||
    (input.action !== 'resolve' && input.action !== 'flag')
  ) {
    return response({ error: 'Invalid report action.' }, 400);
  }

  try {
    const { resourceReports, resourceFiles, resourceReviewEvents } =
      await getCollections();

    const report = await resourceReports.findOne({ id: reportId });
    if (!report) return response({ error: 'Report not found.' }, 404);
    if (report.status !== 'OPEN') {
      return response({ error: 'Report has already been resolved.' }, 409);
    }

    const resource = await resourceFiles.findOne({ id: report.resourceId });
    if (!resource) return response({ error: 'Resource not found.' }, 404);
    if (
      input.action === 'flag' &&
      !canPerformResourceOperation(resource, identity, 'FL')
    ) {
      return response(
        { error: 'Resource cannot be flagged in its current state.' },
        409,
      );
    }

    const eventComment =
      input.action === 'flag'
        ? `${report.reason}: ${report.notes}`
        : `Report ${reportId} resolved.`;

    if (input.action === 'flag') {
      await resourceFiles.updateOne(
        { id: report.resourceId },
        { $set: { status: 'CHG', visibility: 'UNP' } },
      );
      await resourceReviewEvents.insertOne({
        id: randomUUID(),
        resourceId: report.resourceId,
        assignmentId: null,
        actorId: identity.id,
        targetUserId: null,
        eventType: 'FLAGGED',
        fromStatus: resource.status,
        toStatus: 'CHG',
        resourceVersion: resource.currentVersion,
        comment: eventComment,
        createdAt: new Date(),
      });
    }

    const resolvedReport = await resourceReports.findOneAndUpdate(
      { id: reportId, status: 'OPEN' },
      {
        $set: {
          status: 'RESOLVED',
          resolvedById: identity.id,
          resolvedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );
    if (!resolvedReport) {
      return response({ error: 'Report has already been resolved.' }, 409);
    }

    await resourceReviewEvents.insertOne({
      id: randomUUID(),
      resourceId: report.resourceId,
      assignmentId: null,
      actorId: identity.id,
      targetUserId: null,
      eventType: 'REPORT_RESOLVED',
      fromStatus: null,
      toStatus: null,
      resourceVersion: resource.currentVersion,
      comment: eventComment,
      createdAt: new Date(),
    });

    return response({
      id: reportId,
      resolved: true,
      ...(input.action === 'flag' ? { flagged: true } : {}),
    });
  } catch (error) {
    console.error('Report resolution failed.', error);
    return response(
      { error: 'Report resolution is temporarily unavailable.' },
      503,
    );
  }
}
