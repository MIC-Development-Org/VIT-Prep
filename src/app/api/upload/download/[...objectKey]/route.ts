import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { uploadRecords } from '@/db/schema';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { canReadUploadResource } from '@/lib/resource-access';
import {
  getObjectMetadata,
  getObjectStream,
  isMissingStorageObject,
} from '@/lib/storage';

export const runtime = 'nodejs';

const RESOURCE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

function contentDisposition(filename: string) {
  const fallbackName = filename
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\;]/g, '_');
  const encodedName = encodeURIComponent(filename).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodedName}`;
}

async function handleDownload(request: Request, context: DownloadContext) {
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
  const condition = RESOURCE_ID_PATTERN.test(requestedIdOrKey)
    ? eq(uploadRecords.id, requestedIdOrKey)
    : eq(uploadRecords.objectKey, requestedIdOrKey);

  let record;
  try {
    [record] = await getDb()
      .select({
        id: uploadRecords.id,
        uploaderId: uploadRecords.uploaderId,
        objectKey: uploadRecords.objectKey,
        originalFilename: uploadRecords.originalFilename,
        contentType: uploadRecords.contentType,
        size: uploadRecords.size,
        status: uploadRecords.status,
        visibility: uploadRecords.visibility,
        deletedAt: uploadRecords.deletedAt,
      })
      .from(uploadRecords)
      .where(condition)
      .limit(1);
  } catch (error) {
    console.error('Upload record lookup failed.', error);
    return NextResponse.json(
      { error: 'File access is temporarily unavailable.' },
      { status: 503, headers: noStoreHeaders() },
    );
  }

  if (!record || !canReadUploadResource(record, identity)) return notFound();

  if (request.method === 'HEAD') {
    try {
      const metadata = await getObjectMetadata(record.objectKey);
      return new Response(null, {
        headers: {
          ...noStoreHeaders(),
          'Accept-Ranges': metadata.AcceptRanges ?? 'bytes',
          'Content-Type': record.contentType,
          'Content-Length': String(metadata.ContentLength ?? record.size),
          'Content-Disposition': contentDisposition(record.originalFilename),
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
    record.size,
  );
  if (requestedRange.unsatisfiable) {
    return new Response(null, {
      status: 416,
      headers: {
        ...noStoreHeaders(),
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes */${record.size}`,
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
        'Content-Length': String(object.contentLength ?? record.size),
        'Content-Disposition': contentDisposition(record.originalFilename),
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
