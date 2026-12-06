import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { resourceFiles, resourceReports, resourceReviewEvents } from '@/db/schema';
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
  const reason = input.reason;
  const notes = input.notes.trim();

  try {
    const report = await getDb().transaction(async (transaction) => {
      const [resource] = await transaction
        .select()
        .from(resourceFiles)
        .where(eq(resourceFiles.id, resourceId))
        .for('update')
        .limit(1);
      if (!resource || !canPerformResourceOperation(resource, identity, 'RP')) {
        return null;
      }

      const [created] = await transaction
        .insert(resourceReports)
        .values({
          resourceId,
          reporterUserId: identity.kind === 'user' ? identity.id : null,
          reporterGuestId: identity.kind === 'guest' ? identity.id : null,
          reason,
          notes,
        })
        .returning({
          id: resourceReports.id,
          createdAt: resourceReports.createdAt,
        });
      await transaction.insert(resourceReviewEvents).values({
        resourceId,
        actorId: identity.kind === 'user' ? identity.id : null,
        eventType: 'REPORTED',
        resourceVersion: resource.currentVersion,
        comment: `${reason}: ${notes}`,
      });
      return created;
    });
    return report
      ? response(
          {
            id: report.id,
            createdAt: report.createdAt.toISOString(),
            created: true,
          },
          201,
        )
      : response({ error: 'Resource not found.' }, 404);
  } catch (error) {
    console.error('Resource report creation failed.', error);
    return response({ error: 'Report submission is temporarily unavailable.' }, 503);
  }
}
