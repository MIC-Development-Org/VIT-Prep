import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCollections, userIdFilter } from '@/db/client';
import { getAuthenticatedUser } from '@/lib/requester-identity';
import {
  contentTypeMatchesFilename,
  hasValidFileSignature,
  isAllowedContentType,
  isValidFilename,
  MAX_FILE_SIZE,
  validateFileDetails,
} from '@/lib/file-validation';
import { resourceDownloadPath } from '@/lib/resource-url';
import {
  createObjectKey,
  deleteObject,
  getObjectMetadata,
  getObjectPrefix,
  isMissingStorageObject,
  uploadObject,
} from '@/lib/storage';

const MAX_MULTIPART_SIZE = MAX_FILE_SIZE + 1024 * 1024;
const RESOURCE_TYPES = ['Notes', 'PPT', 'Tutorial Sheet', 'PYQ'] as const;
const FORM_FIELDS = new Set([
  'file',
  'title',
  'description',
  'subjectId',
  'subjectCode',
  'subjectName',
  'moduleNumber',
  'resourceType',
  'academicYear',
  'slot',
  'source',
]);

function jsonResponse(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'CDN-Cache-Control': 'no-store',
      'Cloudflare-CDN-Cache-Control': 'no-store',
    },
  });
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_MULTIPART_SIZE) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function formString(data: FormData, key: string, required = true) {
  const values = data.getAll(key);
  if (values.length > 1 || (required && values.length !== 1)) return null;
  const value = values[0];
  return typeof value === 'string' ? value.trim() : required ? null : '';
}

function fileFormat(contentType: string): 'pdf' | 'pptx' | 'docx' | 'image' {
  if (contentType === 'application/pdf') return 'pdf';
  if (
    contentType === 'application/vnd.ms-powerpoint' ||
    contentType ===
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    return 'pptx';
  }
  if (
    contentType === 'application/msword' ||
    contentType ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  return 'image';
}

async function removeUploadedObject(objectKey: string) {
  try {
    await deleteObject(objectKey);
  } catch {
    console.error('Failed to remove an unregistered B2 object.');
  }
}

export async function POST(request: Request) {
  let userId: string | null;
  try {
    userId = await getAuthenticatedUser(request);
  } catch (error) {
    console.error('Upload identity lookup failed.', error);
    return jsonResponse({ error: 'Upload is temporarily unavailable.' }, 503);
  }
  if (!userId) {
    return jsonResponse({ error: 'Authentication required.' }, 401);
  }

  const requestLength = request.headers.get('content-length');
  if (
    requestLength &&
    (!/^\d+$/.test(requestLength) || Number(requestLength) > MAX_MULTIPART_SIZE)
  ) {
    return jsonResponse(
      { error: 'Upload exceeds the 25 MB file limit.' },
      413,
    );
  }

  if (!request.body) {
    return jsonResponse({ error: 'Upload body is required.' }, 400);
  }

  let body: Uint8Array | null;
  try {
    body = await readBody(request);
  } catch (error) {
    console.error('Upload body could not be read.', error);
    return jsonResponse({ error: 'Unable to read upload body.' }, 400);
  }
  if (!body) {
    return jsonResponse(
      { error: 'Upload exceeds the 25 MB file limit.' },
      413,
    );
  }

  let formData: FormData;
  try {
    const headers = new Headers(request.headers);
    headers.delete('content-length');
    const bodyBuffer = new ArrayBuffer(body.byteLength);
    new Uint8Array(bodyBuffer).set(body);
    formData = await new Request(request.url, {
      method: 'POST',
      headers,
      body: new Blob([bodyBuffer]),
    }).formData();
  } catch {
    return jsonResponse({ error: 'Invalid multipart upload.' }, 400);
  }

  if ([...formData.keys()].some((key) => !FORM_FIELDS.has(key))) {
    return jsonResponse({ error: 'Invalid upload details.' }, 400);
  }
  const files = formData.getAll('file');
  if (files.length !== 1 || !(files[0] instanceof File)) {
    return jsonResponse({ error: 'A single file is required.' }, 400);
  }

  const file = files[0];
  const title = formString(formData, 'title');
  const description = formString(formData, 'description', false);
  const subjectId = formString(formData, 'subjectId');
  const subjectCode = formString(formData, 'subjectCode');
  const subjectName = formString(formData, 'subjectName');
  const moduleNumber = Number(formString(formData, 'moduleNumber'));
  const resourceType = formString(formData, 'resourceType');
  const academicYear = formString(formData, 'academicYear', false);
  const slot = formString(formData, 'slot', false);
  const source = formString(formData, 'source', false);
  const validResourceType = RESOURCE_TYPES.find(
    (candidate) => candidate === resourceType,
  );

  if (source !== '' && source !== 'mongodb-b2') {
    return jsonResponse(
      { error: 'Use the MongoDB + Dropbox upload endpoint for that destination.' },
      400,
    );
  }

  if (
    !isValidFilename(file.name) ||
    !isAllowedContentType(file.type) ||
    !contentTypeMatchesFilename(file.name, file.type) ||
    validateFileDetails(file.name, file.type, file.size) ||
    title === null ||
    title.length === 0 ||
    title.length > 255 ||
    subjectId === null ||
    subjectId.length === 0 ||
    subjectId.length > 80 ||
    subjectCode === null ||
    subjectCode.length === 0 ||
    subjectCode.length > 32 ||
    subjectName === null ||
    subjectName.length === 0 ||
    subjectName.length > 255 ||
    !Number.isInteger(moduleNumber) ||
    moduleNumber < 1 ||
    moduleNumber > 5 ||
    !validResourceType ||
    description === null ||
    description.length > 4000 ||
    academicYear === null ||
    academicYear.length > 120 ||
    slot === null ||
    slot.length > 80
  ) {
    return jsonResponse({ error: 'Invalid upload details.' }, 400);
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(await file.arrayBuffer());
  } catch (error) {
    console.error('Uploaded file could not be read.', error);
    return jsonResponse({ error: 'Unable to read uploaded file.' }, 400);
  }
  if (!hasValidFileSignature(bytes, file.type)) {
    return jsonResponse(
      { error: 'File content does not match its content type.' },
      400,
    );
  }

  let uploader;
  try {
    const { users } = await getCollections();
    uploader = await users.findOne(userIdFilter(userId), {
      projection: { name: 1, email: 1 },
    });
  } catch (error) {
    console.error('Upload owner lookup failed.', error);
    return jsonResponse({ error: 'Upload is temporarily unavailable.' }, 503);
  }
  if (!uploader) {
    return jsonResponse({ error: 'Authentication required.' }, 401);
  }

  let objectKey: string | null = null;
  try {
    objectKey = createObjectKey(userId, file.name);
    await uploadObject(objectKey, bytes, file.type);

    const metadata = await getObjectMetadata(objectKey);
    if (
      metadata.ContentLength !== file.size ||
      metadata.ContentType !== file.type
    ) {
      await removeUploadedObject(objectKey);
      return jsonResponse(
        { error: 'Stored file metadata does not match the upload.' },
        502,
      );
    }
    const storedPrefix = await getObjectPrefix(objectKey);
    if (!hasValidFileSignature(storedPrefix, file.type)) {
      await removeUploadedObject(objectKey);
      return jsonResponse(
        { error: 'Stored file content does not match its content type.' },
        502,
      );
    }
  } catch (error) {
    if (objectKey) {
      await removeUploadedObject(objectKey);
    }
    if (isMissingStorageObject(error)) {
      return jsonResponse({ error: 'Uploaded file was not found.' }, 404);
    }
    console.error('B2 upload verification failed.', error);
    return jsonResponse({ error: 'Uploaded file could not be verified.' }, 502);
  }

  const id = randomUUID();
  const fileUrl = resourceDownloadPath(id);
  const createdAt = new Date();
  const record = { id, status: 'DFT' as const, createdAt };
  try {
    const { resourceFiles, resourceCatalog } = await getCollections();
    await resourceFiles.insertOne({
      id,
      uploaderId: userId,
      objectKey,
      contentType: file.type,
      contentLength: file.size,
      status: 'DFT',
      visibility: 'UNP',
      deletedAt: null,
      currentVersion: 1,
      migrationAttention: false,
      createdAt,
    });

    await resourceCatalog.insertOne({
      resourceId: id,
      title,
      description,
      subjectId,
      subjectCode,
      subjectName,
      moduleNumber,
      resourceType: validResourceType,
      academicYear: academicYear || null,
      slot: slot || null,
    });
  } catch (error) {
    await removeUploadedObject(objectKey);
    console.error('Resource metadata persistence failed.', error);
    return jsonResponse(
      { error: 'Resource metadata could not be saved.' },
      503,
    );
  }

  return jsonResponse(
    {
      ...record,
      source: 'mongodb-b2',
      fileUrl,
      uploaderName: uploader.name || uploader.email,
      uploaderEmail: uploader.email,
      uploaderRegNo: '',
      fileFormat: fileFormat(file.type),
      fileSize: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
    },
    201,
  );
}
