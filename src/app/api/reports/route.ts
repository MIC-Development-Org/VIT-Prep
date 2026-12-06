import { desc, eq } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import {
  resourceCatalog,
  resourceFiles,
  resourceReports,
  users,
} from '@/db/schema';
import { resolveRequesterIdentity } from '@/lib/requester-identity';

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

export async function GET(request: Request) {
  await connection();
  try {
    const identity = await resolveRequesterIdentity(request);
    if (
      identity.kind !== 'user' ||
      (identity.role !== 'moderator' && identity.role !== 'admin')
    ) {
      return response({ error: 'Moderation permission required.' }, 403);
    }

    const records = await getDb()
      .select({
        id: resourceReports.id,
        resourceId: resourceReports.resourceId,
        reason: resourceReports.reason,
        notes: resourceReports.notes,
        status: resourceReports.status,
        createdAt: resourceReports.createdAt,
        resourceTitle: resourceCatalog.title,
        reporterName: users.name,
        reporterEmail: users.email,
      })
      .from(resourceReports)
      .innerJoin(
        resourceFiles,
        eq(resourceFiles.id, resourceReports.resourceId),
      )
      .innerJoin(
        resourceCatalog,
        eq(resourceCatalog.resourceId, resourceFiles.id),
      )
      .leftJoin(users, eq(users.id, resourceReports.reporterUserId))
      .orderBy(desc(resourceReports.createdAt));
    return response(
      records.map((record) => ({
        id: record.id,
        resourceId: record.resourceId,
        resourceTitle: record.resourceTitle,
        reason: record.reason,
        notes: record.notes,
        reportedBy: record.reporterName || record.reporterEmail || 'Guest',
        timestamp: record.createdAt.toISOString(),
        resolved: record.status === 'RESOLVED',
      })),
    );
  } catch (error) {
    console.error('Resource reports lookup failed.', error);
    return response({ error: 'Reports are temporarily unavailable.' }, 503);
  }
}
