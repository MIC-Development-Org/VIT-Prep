import { connection, NextResponse } from 'next/server';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { getSecondaryDb, getSecondaryDropbox } from '@/lib/secondary-backends';
import { isResourceId } from '@/lib/resource-url';
import { fileFormatFromContentType } from '@/lib/file-formats';
import {
  hasValidFileSignature,
  isAllowedContentType,
  isValidFilename,
  validateFileDetails,
  MAX_FILE_SIZE,
} from '@/lib/file-validation';
import { serveSecondaryResourceFile } from '@/lib/secondary-resource-file';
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
  const { resourceId } = await context.params;
  return serveSecondaryResourceFile(request, resourceId, true);
}

export async function GET(request: Request, context: RouteContext) {
  const { resourceId } = await context.params;
  return serveSecondaryResourceFile(request, resourceId, false);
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
  const replacementFileFormat = fileFormatFromContentType(file.type);
  if (
    !replacementFileFormat ||
    !isValidFilename(file.name) ||
    !isAllowedContentType(file.type) ||
    validateFileDetails(file.name, file.type, file.size) ||
    file.size > MAX_FILE_SIZE
  ) {
    return NextResponse.json(
      { error: 'Invalid replacement file.' },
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
    let bytes: Buffer;
    try {
      bytes = Buffer.from(await file.arrayBuffer());
    } catch {
      return NextResponse.json(
        { error: 'Unable to read replacement file.' },
        { status: 400, headers: noStoreHeaders() },
      );
    }
    if (!hasValidFileSignature(bytes, file.type)) {
      return NextResponse.json(
        { error: 'Replacement file content does not match its content type.' },
        { status: 400, headers: noStoreHeaders() },
      );
    }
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
          fileFormat: replacementFileFormat,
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
