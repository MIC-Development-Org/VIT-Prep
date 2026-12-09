import { connection, NextResponse } from 'next/server';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { getSecondaryDb, getSecondaryDropbox } from '@/lib/secondary-backends';
import { isResourceId } from '@/lib/resource-url';
import type { SecondaryResourceRecord } from '@/lib/secondary-resource-types';

type RouteContext = { params: Promise<{ resourceId: string }> };

function noStoreHeaders(extra: Record<string, string> = {}) {
  return {
    'Cache-Control': 'private, no-store',
    'CDN-Cache-Control': 'no-store',
    'Cloudflare-CDN-Cache-Control': 'no-store',
    ...extra,
  };
}

export async function HEAD(request: Request, context: RouteContext) {
  return serve(request, context, true);
}

export async function GET(request: Request, context: RouteContext) {
  return serve(request, context, false);
}

export async function POST(request: Request, context: RouteContext) {
  await connection();
  const { resourceId } = await context.params;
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
    console.error('Secondary replacement identity lookup failed.', error);
    return NextResponse.json(
      { error: 'Authentication is temporarily unavailable; MongoDB is required.' },
      { status: 503, headers: noStoreHeaders() },
    );
  }
  if (identity.kind !== 'user') {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401, headers: noStoreHeaders() },
    );
  }
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: 'Invalid multipart replacement.' },
      { status: 400, headers: noStoreHeaders() },
    );
  }
  const file = formData.get('file');
  if (!(file instanceof File) || formData.getAll('file').length !== 1) {
    return NextResponse.json(
      { error: 'A single replacement file is required.' },
      { status: 400, headers: noStoreHeaders() },
    );
  }
  try {
    const db = await getSecondaryDb();
    const collection = db.collection<SecondaryResourceRecord>('resources');
    const record = await collection.findOne({
      _id: resourceId.toLowerCase(),
      deletedAt: null,
    });
    if (!record) {
      return NextResponse.json(
        { error: 'Resource not found.' },
        { status: 404, headers: noStoreHeaders() },
      );
    }
    const owner = record.uploaderId === identity.id;
    const admin = identity.role === 'admin';
    if (
      (!owner && !admin) ||
      !['DFT', 'CHG'].includes(record.status)
    ) {
      return NextResponse.json(
        { error: 'File replacement is not permitted.' },
        { status: 403, headers: noStoreHeaders() },
      );
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const dropbox = getSecondaryDropbox();
    const newPath = `${record.dropboxPath.replace(/\/[^/]+$/, '')}/v${record.currentVersion + 1}-${file.name.replace(/[^a-zA-Z0-9._-]+/g, '-')}`;
    await dropbox.filesUpload({
      path: newPath,
      mode: { '.tag': 'add' },
      autorename: false,
      mute: false,
      strict_conflict: false,
      contents: bytes,
    });
    const result = await collection.findOneAndUpdate(
      { _id: record._id, currentVersion: record.currentVersion },
      {
        $set: {
          dropboxPath: newPath,
          contentType: file.type,
          contentLength: file.size,
          fileFormat:
            file.type === 'application/pdf'
              ? 'pdf'
              : file.type.includes('presentation') ||
                  file.type.includes('powerpoint')
                ? 'pptx'
                : file.type.includes('document') ||
                    file.type === 'application/msword'
                  ? 'docx'
                  : 'image',
          currentVersion: record.currentVersion + 1,
          updatedAt: new Date().toISOString(),
        },
      },
      { returnDocument: 'after' },
    );
    if (!result) {
      await dropbox.filesDeleteV2({ path: newPath }).catch(() => undefined);
      return NextResponse.json(
        { error: 'Resource changed during replacement.' },
        { status: 409, headers: noStoreHeaders() },
      );
    }
    await dropbox.filesDeleteV2({ path: record.dropboxPath }).catch(
      (error) => console.error('Old Dropbox replacement object cleanup failed.', error),
    );
    await db.collection('reviewEvents').insertOne({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
      resourceId: record._id,
      source: 'mongodb-dropbox',
      actorId: identity.id,
      eventType: 'FILE_REPLACED',
      fromStatus: record.status,
      toStatus: record.status,
      comment: null,
      resourceVersion: record.currentVersion + 1,
      createdAt: new Date().toISOString(),
    });
    return NextResponse.json(
      { replaced: true, version: record.currentVersion + 1 },
      { status: 200, headers: noStoreHeaders() },
    );
  } catch (error) {
    console.error('MongoDB + Dropbox file replacement failed.', error);
    return NextResponse.json(
      { error: 'File replacement is temporarily unavailable.' },
      { status: 502, headers: noStoreHeaders() },
    );
  }
}

async function serve(request: Request, context: RouteContext, headOnly: boolean) {
  await connection();
  const { resourceId } = await context.params;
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
