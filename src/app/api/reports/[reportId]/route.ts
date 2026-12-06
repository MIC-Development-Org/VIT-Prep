import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { resourceFiles, resourceReports, resourceReviewEvents } from '@/db/schema';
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
    const result = await getDb().transaction(async (transaction) => {
      const [report] = await transaction
        .select()
        .from(resourceReports)
        .where(eq(resourceReports.id, reportId))
        .for('update')
        .limit(1);
      if (!report) return { error: 'Report not found.', status: 404 };
      if (report.status !== 'OPEN') {
        return { error: 'Report has already been resolved.', status: 409 };
      }

      const [resource] = await transaction
        .select()
        .from(resourceFiles)
        .where(eq(resourceFiles.id, report.resourceId))
        .for('update')
        .limit(1);
      if (!resource) return { error: 'Resource not found.', status: 404 };
      if (
        input.action === 'flag' &&
        !canPerformResourceOperation(resource, identity, 'FL')
      ) {
        return { error: 'Resource cannot be flagged in its current state.', status: 409 };
      }

      const eventComment =
        input.action === 'flag'
          ? `${report.reason}: ${report.notes}`
          : `Report ${reportId} resolved.`;
      if (input.action === 'flag') {
        await transaction
          .update(resourceFiles)
          .set({ status: 'CHG', visibility: 'UNP' })
          .where(eq(resourceFiles.id, report.resourceId));
        await transaction.insert(resourceReviewEvents).values({
          resourceId: report.resourceId,
          actorId: identity.id,
          eventType: 'FLAGGED',
          fromStatus: resource.status,
          toStatus: 'CHG',
          resourceVersion: resource.currentVersion,
          comment: eventComment,
        });
      }

      await transaction
        .update(resourceReports)
        .set({
          status: 'RESOLVED',
          resolvedById: identity.id,
          resolvedAt: new Date(),
        })
        .where(eq(resourceReports.id, reportId));
      await transaction.insert(resourceReviewEvents).values({
        resourceId: report.resourceId,
        actorId: identity.id,
        eventType: 'REPORT_RESOLVED',
        resourceVersion: resource.currentVersion,
        comment: eventComment,
      });
      return {
        value: {
          id: reportId,
          resolved: true,
          ...(input.action === 'flag' ? { flagged: true } : {}),
        },
        status: 200,
      };
    });
    return 'error' in result
      ? response({ error: result.error }, result.status)
      : response(result.value, result.status);
  } catch (error) {
    console.error('Report resolution failed.', error);
    return response({ error: 'Report resolution is temporarily unavailable.' }, 503);
  }
}
