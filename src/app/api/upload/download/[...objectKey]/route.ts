import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { resourceFiles, resourceReviewAssignments } from '@/db/schema';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { canPerformResourceOperation } from '@/lib/resource-access';
import { isResourceId } from '@/lib/resource-url';
import {
  getObjectMetadata,
  getObjectStream,
  isMissingStorageObject,
} from '@/lib/storage';

type DownloadContext = {
  params: Promise<{ objectKey: string[] }>;
};

function noStoreHeaders(): Record<string, string> {
  return {
    'Cache-Control': 'private, no-store',
    'CDN-Cache-Control': 'no-store',
    'Cloudflare-CDN-Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
}

function notFound() {
  return new Response(null, { status: 404, headers: noStoreHeaders() });
}

function parseRange(range: string | null, size: number) {
  if (!range) return { range: null, unsatisfiable: false };
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  if (!match || (!match[1] && !match[2]) || size < 1) {
    return { range: null, unsatisfiable: true };
  }

  let start: number;
  let end: number;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength < 1) {
      return { range: null, unsatisfiable: true };
    }
    start = Math.max(size - suffixLength, 0);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start >= size ||
      start > end
    ) {
      return { range: null, unsatisfiable: true };
    }
    end = Math.min(end, size - 1);
  }

  return { range: `bytes=${start}-${end}`, unsatisfiable: false };
}

function contentDisposition(contentType: string, operation: 'PV' | 'DW') {
  return contentType === 'application/pdf' && operation === 'PV'
    ? 'inline'
    : 'attachment; filename="resource"';
}

async function handleDownload(request: Request, context: DownloadContext) {
  const requestUrl = new URL(request.url);
  const query = [...requestUrl.searchParams.entries()];
  const operation =
    query.length === 0
      ? 'PV'
      : query.length === 1 &&
          query[0][0] === 'operation' &&
          query[0][1] === 'DW'
        ? 'DW'
        : null;
  if (!operation) return notFound();

  let identity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Download identity lookup failed.', error);
    return NextResponse.json(
      { error: 'File access is temporarily unavailable.' },
      { status: 503, headers: noStoreHeaders() },
    );
  }

  const { objectKey: keyParts } = await context.params;
  const requestedIdOrKey = keyParts.join('/');
  if (!isResourceId(requestedIdOrKey)) return notFound();

  let record;
  try {
    [record] = await getDb()
      .select({
        id: resourceFiles.id,
        uploaderId: resourceFiles.uploaderId,
        objectKey: resourceFiles.objectKey,
        contentType: resourceFiles.contentType,
        contentLength: resourceFiles.contentLength,
        status: resourceFiles.status,
        visibility: resourceFiles.visibility,
        deletedAt: resourceFiles.deletedAt,
        currentVersion: resourceFiles.currentVersion,
      })
      .from(resourceFiles)
      .where(eq(resourceFiles.id, requestedIdOrKey))
      .limit(1);
  } catch (error) {
    console.error('Upload record lookup failed.', error);
    return NextResponse.json(
      { error: 'File access is temporarily unavailable.' },
      { status: 503, headers: noStoreHeaders() },
    );
  }

  if (!record) return notFound();
  let activeReviewer = false;
  if (identity.kind === 'user') {
    try {
      const [assignment] = await getDb()
        .select({ id: resourceReviewAssignments.id })
        .from(resourceReviewAssignments)
        .where(
          and(
            eq(resourceReviewAssignments.resourceId, record.id),
            eq(resourceReviewAssignments.reviewerId, identity.id),
            eq(
              resourceReviewAssignments.resourceVersion,
              record.currentVersion,
            ),
            eq(resourceReviewAssignments.assignmentStatus, 'ACTIVE'),
          ),
        )
        .limit(1);
      activeReviewer = Boolean(assignment);
    } catch (error) {
      console.error('Resource reviewer lookup failed.', error);
      return NextResponse.json(
        { error: 'File access is temporarily unavailable.' },
        { status: 503, headers: noStoreHeaders() },
      );
    }
  }
  if (
    !canPerformResourceOperation(record, identity, operation, {
      activeReviewer,
    })
  ) {
    return notFound();
  }

  if (request.method === 'HEAD') {
    try {
      const metadata = await getObjectMetadata(record.objectKey);
      return new Response(null, {
        headers: {
          ...noStoreHeaders(),
          'Accept-Ranges': metadata.AcceptRanges ?? 'bytes',
          'Content-Type': record.contentType,
          'Content-Length': String(
            metadata.ContentLength ?? record.contentLength,
          ),
          'Content-Disposition': contentDisposition(record.contentType, operation),
        },
      });
    } catch (error) {
      if (isMissingStorageObject(error)) return notFound();
      console.error('B2 metadata lookup failed.', error);
      return NextResponse.json(
        { error: 'File could not be retrieved.' },
        { status: 502, headers: noStoreHeaders() },
      );
    }
  }

  const requestedRange = parseRange(
    request.headers.get('range'),
    record.contentLength,
  );
  if (requestedRange.unsatisfiable) {
    return new Response(null, {
      status: 416,
      headers: {
        ...noStoreHeaders(),
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes */${record.contentLength}`,
      },
    });
  }

  try {
    const object = await getObjectStream(
      record.objectKey,
      requestedRange.range ?? undefined,
    );
    if (requestedRange.range && !object.contentRange) {
      console.error('B2 did not honor the requested byte range.');
      return NextResponse.json(
        { error: 'File range could not be retrieved.' },
        { status: 502, headers: noStoreHeaders() },
      );
    }

    return new Response(object.stream, {
      status: object.contentRange ? 206 : 200,
      headers: {
        ...noStoreHeaders(),
        'Accept-Ranges': object.acceptRanges ?? 'bytes',
        'Content-Type': record.contentType,
        'Content-Length': String(
          object.contentLength ?? record.contentLength,
        ),
        'Content-Disposition': contentDisposition(record.contentType, operation),
        ...(object.contentRange
          ? { 'Content-Range': object.contentRange }
          : {}),
      },
    });
  } catch (error) {
    if (isMissingStorageObject(error)) return notFound();
    console.error('B2 object retrieval failed.', error);
    return NextResponse.json(
      { error: 'File could not be retrieved.' },
      { status: 502, headers: noStoreHeaders() },
    );
  }
}

export function GET(request: Request, context: DownloadContext) {
  return handleDownload(request, context);
}

export function HEAD(request: Request, context: DownloadContext) {
  return handleDownload(request, context);
}
