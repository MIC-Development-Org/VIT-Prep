import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCollections } from '@/db/client';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { canPerformResourceOperation } from '@/lib/resource-access';
import { isResourceId } from '@/lib/resource-url';
import type { RequesterIdentity } from '@/lib/resource-access';

type RouteContext = {
  params: Promise<{ resourceId: string }>;
};

const REASONS = new Set([
  'INCORRECT_CONTENT',
  'DUPLICATE',
  'INAPPROPRIATE',
  'WRONG_TAGGING',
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
  let identity: RequesterIdentity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Resource report identity lookup failed.', error);
    return response({ error: 'Reporting is temporarily unavailable.' }, 503);
  }
  if (identity.kind !== 'user' && identity.kind !== 'guest') {
    return response({ error: 'A valid visitor identity is required.' }, 401);
  }
  const { resourceId } = await context.params;
  if (!isResourceId(resourceId)) {
    return response({ error: 'Resource not found.' }, 404);
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return response({ error: 'Invalid report.' }, 400);
  }
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).length !== 2 ||
    !('reason' in input) ||
    !('notes' in input) ||
    typeof input.reason !== 'string' ||
    !REASONS.has(input.reason) ||
    typeof input.notes !== 'string' ||
    input.notes.trim().length === 0 ||
    input.notes.trim().length > 2000
  ) {
    return response({ error: 'Invalid report.' }, 400);
  }
  const reason = input.reason as
    | 'INCORRECT_CONTENT'
    | 'DUPLICATE'
    | 'INAPPROPRIATE'
    | 'WRONG_TAGGING';
  const notes = input.notes.trim();

  try {
    const { resourceFiles, resourceReports, resourceReviewEvents } =
      await getCollections();

    const resource = await resourceFiles.findOne({ id: resourceId });
    if (!resource || !canPerformResourceOperation(resource, identity, 'RP')) {
      return response({ error: 'Resource not found.' }, 404);
    }

    const reportId = randomUUID();
    const createdAt = new Date();
    await resourceReports.insertOne({
      id: reportId,
      resourceId,
      reporterUserId: identity.kind === 'user' ? identity.id : null,
      reporterGuestId: identity.kind === 'guest' ? identity.id : null,
      reason,
      notes,
      status: 'OPEN',
      resolvedById: null,
      resolvedAt: null,
      createdAt,
    });

    await resourceReviewEvents.insertOne({
      id: randomUUID(),
      resourceId,
      assignmentId: null,
      actorId: identity.kind === 'user' ? identity.id : null,
      targetUserId: null,
      eventType: 'REPORTED',
      fromStatus: null,
      toStatus: null,
      resourceVersion: resource.currentVersion,
      comment: `${reason}: ${notes}`,
      createdAt,
    });

    return response(
      {
        id: reportId,
        createdAt: createdAt.toISOString(),
        created: true,
      },
      201,
    );
  } catch (error) {
    console.error('Resource report creation failed.', error);
    return response(
      { error: 'Report submission is temporarily unavailable.' },
      503,
    );
  }
}
