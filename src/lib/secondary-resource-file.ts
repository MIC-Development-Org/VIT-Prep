import 'server-only';

import { connection, NextResponse } from 'next/server';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { getSecondaryDb, getSecondaryDropbox } from '@/lib/secondary-backends';
import { isResourceId } from '@/lib/resource-url';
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
    const published =
      record.visibility === 'PUB' &&
      (record.status === 'APR' || record.status === 'ARC');
    const owner =
      identity.kind === 'user' && record.uploaderId === identity.id;
    const moderator =
      identity.kind === 'user' &&
      (identity.role === 'moderator' || identity.role === 'admin');
    const reviewer =
      identity.kind === 'user' &&
      record.status === 'PND' &&
      record.activeReviewerId === identity.id;
    if (!published && !owner && !reviewer && !moderator) {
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
        }),
      });
    }

    const download = await getSecondaryDropbox().filesDownload({
      path: record.dropboxPath,
    });
    const bytes = download.result.fileBinary
      ? Buffer.from(download.result.fileBinary)
      : Buffer.from(await download.result.fileBlob.arrayBuffer());
    const range = request.headers.get('range');
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Number(match[2]) : bytes.length - 1;
        if (
          Number.isInteger(start) &&
          Number.isInteger(end) &&
          start >= 0 &&
          end >= start &&
          start < bytes.length
        ) {
          const boundedEnd = Math.min(end, bytes.length - 1);
          const chunk = bytes.subarray(start, boundedEnd + 1);
          return new NextResponse(chunk, {
            status: 206,
            headers: noStoreHeaders({
              'Content-Type': record.contentType,
              'Content-Length': String(chunk.length),
              'Accept-Ranges': 'bytes',
              'Content-Range': `bytes ${start}-${boundedEnd}/${bytes.length}`,
            }),
          });
        }
      }
      return new NextResponse(null, {
        status: 416,
        headers: noStoreHeaders({
          'Content-Range': `bytes */${bytes.length}`,
          'Accept-Ranges': 'bytes',
        }),
      });
    }
    return new NextResponse(bytes, {
      status: 200,
      headers: noStoreHeaders({
        'Content-Type': record.contentType,
        'Content-Length': String(bytes.length),
        'Content-Disposition':
          record.fileFormat === 'pdf'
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
