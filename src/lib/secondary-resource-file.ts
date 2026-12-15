import 'server-only';

import { connection, NextResponse } from 'next/server';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { getSecondaryDb, getSecondaryDropbox } from '@/lib/secondary-backends';
import { isResourceId } from '@/lib/resource-url';
import { canPerformResourceOperation } from '@/lib/resource-access';
import { parseByteRange } from '@/lib/byte-range';
import type { SecondaryResourceRecord } from '@/lib/secondary-resource-types';

function noStoreHeaders(extra: Record<string, string> = {}) {
  return {
    'Cache-Control': 'private, no-store',
    'CDN-Cache-Control': 'no-store',
    'Cloudflare-CDN-Cache-Control': 'no-store',
    ...extra,
  };
}

export async function serveSecondaryResourceFile(
  request: Request,
  resourceId: string,
  headOnly: boolean,
) {
  await connection();
  const query = [...new URL(request.url).searchParams.entries()];
  const operation =
    query.length === 0
      ? 'PV'
      : query.length === 1 &&
          query[0][0] === 'operation' &&
          (query[0][1] === 'PV' || query[0][1] === 'DW')
        ? query[0][1]
        : null;
  if (!operation) {
    return NextResponse.json(
      { error: 'Resource not found.' },
      { status: 404, headers: noStoreHeaders() },
    );
  }
  if (!isResourceId(resourceId)) {
    return NextResponse.json(
      { error: 'Resource not found.' },
      { status: 404, headers: noStoreHeaders() },
    );
  }
  let identity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Secondary file identity lookup failed.', error);
    return NextResponse.json(
      { error: 'Authentication is temporarily unavailable; MongoDB is required.' },
      { status: 503, headers: noStoreHeaders() },
    );
  }
  if (identity.kind === 'anonymous' || identity.kind === 'invalid') {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401, headers: noStoreHeaders() },
    );
  }

  try {
    const db = await getSecondaryDb();
    const record = await db
      .collection<SecondaryResourceRecord>('resources')
      .findOne({ _id: resourceId.toLowerCase(), deletedAt: null });
    if (!record) {
      return NextResponse.json(
        { error: 'Resource not found.' },
        { status: 404, headers: noStoreHeaders() },
      );
    }
    const allowed = canPerformResourceOperation(
      {
        uploaderId: record.uploaderId,
        status: record.status,
        visibility: record.visibility,
        deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
      },
      identity,
      operation,
      {
        activeReviewer:
          identity.kind === 'user' &&
          record.activeReviewerId === identity.id,
      },
    );
    if (!allowed) {
      return NextResponse.json(
        { error: 'You do not have permission to view this resource.' },
        { status: 404, headers: noStoreHeaders() },
      );
    }

    if (headOnly) {
      return new NextResponse(null, {
        status: 200,
        headers: noStoreHeaders({
          'Content-Type': record.contentType,
          'Content-Length': String(record.contentLength),
          'Accept-Ranges': 'bytes',
          'Content-Disposition':
            record.fileFormat === 'pdf' && operation === 'PV'
              ? `inline; filename="${record.title.replace(/["\\]/g, '_')}.pdf"`
              : 'attachment',
        }),
      });
    }

    const range = parseByteRange(
      request.headers.get('range'),
      record.contentLength,
    );
    if (range.kind === 'invalid') {
      return new NextResponse(null, {
        status: 416,
        headers: noStoreHeaders({
          'Content-Range': `bytes */${record.contentLength}`,
          'Accept-Ranges': 'bytes',
        }),
      });
    }

    const download = await getSecondaryDropbox().filesDownload(
      { path: record.dropboxPath },
      range.kind === 'range'
        ? { extraHeaders: { Range: range.header } }
        : undefined,
    );
    const bytes = download.result.fileBinary
      ? Buffer.from(download.result.fileBinary)
      : Buffer.from(await download.result.fileBlob.arrayBuffer());
    if (range.kind === 'range') {
      const contentRange = download.headers.get('content-range');
      const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(contentRange ?? '');
      const expectedLength = range.end - range.start + 1;
      if (
        download.status !== 206 ||
        !match ||
        Number(match[1]) !== range.start ||
        Number(match[2]) !== range.end ||
        Number(match[3]) !== record.contentLength ||
        bytes.length !== expectedLength
      ) {
        console.error('Dropbox did not honor the requested byte range.');
        return NextResponse.json(
          { error: 'The requested file range could not be retrieved.' },
          { status: 502, headers: noStoreHeaders() },
        );
      }
      return new NextResponse(bytes, {
        status: 206,
        headers: noStoreHeaders({
          'Content-Type': record.contentType,
          'Content-Length': String(bytes.length),
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${range.start}-${range.end}/${record.contentLength}`,
          'Content-Disposition':
            record.fileFormat === 'pdf' && operation === 'PV'
              ? `inline; filename="${record.title.replace(/["\\]/g, '_')}.pdf"`
              : 'attachment',
        }),
      });
    }
    if (bytes.length !== record.contentLength || download.status !== 200) {
      console.error('Dropbox returned an incomplete full-file response.');
      return NextResponse.json(
        { error: 'The Dropbox resource could not be loaded.' },
        { status: 502, headers: noStoreHeaders() },
      );
    }
    return new NextResponse(bytes, {
      status: 200,
      headers: noStoreHeaders({
        'Content-Type': record.contentType,
        'Content-Length': String(bytes.length),
        'Content-Disposition':
          record.fileFormat === 'pdf' && operation === 'PV'
            ? `inline; filename="${record.title.replace(/["\\]/g, '_')}.pdf"`
            : 'attachment',
        'Accept-Ranges': 'bytes',
      }),
    });
  } catch (error) {
    console.error('MongoDB + Dropbox file delivery failed.', error);
    return NextResponse.json(
      { error: 'The Dropbox resource could not be loaded.' },
      { status: 502, headers: noStoreHeaders() },
    );
  }
}
