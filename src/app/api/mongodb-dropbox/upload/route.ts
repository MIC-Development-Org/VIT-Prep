import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCollections, userIdFilter } from '@/db/client';
import { getAuthenticatedUser } from '@/lib/requester-identity';
import {
  getSecondaryDb,
  getSecondaryDropbox,
  secondaryDropboxPath,
} from '@/lib/secondary-backends';
import { resourceDownloadPath } from '@/lib/resource-url';
import {
  contentTypeMatchesFilename,
  hasValidFileSignature,
  isAllowedContentType,
  isValidFilename,
  validateFileDetails,
  MAX_FILE_SIZE,
} from '@/lib/file-validation';
import type { SecondaryResourceRecord } from '@/lib/secondary-resource-types';
import type { FileFormat, ResourceType } from '@/types';
import { connection } from 'next/server';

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

function fileFormat(contentType: string): FileFormat {
  if (contentType === 'application/pdf') return 'pdf';
  if (contentType === 'application/msword' ||
      contentType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  if (contentType === 'application/vnd.ms-powerpoint' ||
      contentType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') return 'pptx';
  return 'image';
}

export async function POST(request: Request) {
  await connection();
  let userId: string | null;
  try {
    userId = await getAuthenticatedUser(request);
  } catch (error) {
    console.error('Secondary upload identity lookup failed.', error);
    return response(
      { error: 'Authentication is temporarily unavailable; MongoDB is required for existing sessions.' },
      503,
    );
  }
  if (!userId) return response({ error: 'Authentication required.' }, 401);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return response({ error: 'Invalid multipart upload.' }, 400);
  }
  if ([...formData.keys()].some((key) =>
    !['file', 'title', 'description', 'subjectId', 'subjectCode',
      'subjectName', 'moduleNumber', 'resourceType', 'academicYear', 'slot',
      'source'].includes(key),
  )) {
    return response({ error: 'Invalid upload details.' }, 400);
  }
  const source = formData.get('source');
  if (source !== 'mongodb-dropbox') {
    return response({ error: 'Invalid secondary storage destination.' }, 400);
  }
  const files = formData.getAll('file');
  if (files.length !== 1 || !(files[0] instanceof File)) {
    return response({ error: 'A single file is required.' }, 400);
  }
  const file = files[0];
  const getText = (key: string, required = true) => {
    const values = formData.getAll(key);
    if (values.length !== 1) return required ? null : '';
    return typeof values[0] === 'string' ? values[0].trim() : null;
  };
  const title = getText('title');
  const description = getText('description', false) ?? '';
  const subjectId = getText('subjectId');
  const subjectCode = getText('subjectCode');
  const subjectName = getText('subjectName');
  const moduleNumber = Number(getText('moduleNumber'));
  const resourceType = getText('resourceType');
  const academicYear = getText('academicYear', false) ?? '';
  const slot = getText('slot', false) ?? '';
  const validType = (['Notes', 'PPT', 'Tutorial Sheet', 'PYQ'] as ResourceType[])
    .find((value) => value === resourceType);

  if (
    !isValidFilename(file.name) ||
    !isAllowedContentType(file.type) ||
    !contentTypeMatchesFilename(file.name, file.type) ||
    validateFileDetails(file.name, file.type, file.size) ||
    file.size > MAX_FILE_SIZE ||
    !title || title.length > 255 ||
    !subjectId || subjectId.length > 80 ||
    !subjectCode || subjectCode.length > 32 ||
    !subjectName || subjectName.length > 255 ||
    !Number.isInteger(moduleNumber) || moduleNumber < 1 || moduleNumber > 5 ||
    !validType || description.length > 4000 ||
    academicYear.length > 120 || slot.length > 80
  ) {
    return response({ error: 'Invalid upload details.' }, 400);
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(await file.arrayBuffer());
  } catch {
    return response({ error: 'Unable to read uploaded file.' }, 400);
  }
  if (!hasValidFileSignature(bytes, file.type)) {
    return response({ error: 'File content does not match its content type.' }, 400);
  }

  let uploader;
  try {
    const { users } = await getCollections();
    uploader = await users.findOne(userIdFilter(userId), {
      projection: { name: 1, email: 1, regNo: 1 },
    });
  } catch (error) {
    console.error('Secondary upload owner lookup failed.', error);
    return response(
      { error: 'Authentication is temporarily unavailable; MongoDB is required.' },
      503,
    );
  }
  if (!uploader) return response({ error: 'Authentication required.' }, 401);

  const id = randomUUID();
  const dropboxPath = secondaryDropboxPath(id, file.name);
  let uploaded = false;
  try {
    const dropbox = getSecondaryDropbox();
    await dropbox.filesUpload({
      path: dropboxPath,
      mode: { '.tag': 'add' },
      autorename: false,
      mute: false,
      strict_conflict: false,
      contents: bytes,
    });
    uploaded = true;

    const db = await getSecondaryDb();
    const now = new Date().toISOString();
    const record: SecondaryResourceRecord = {
      _id: id,
      source: 'mongodb-dropbox',
      title,
      description,
      subjectId,
      subjectCode,
      subjectName,
      moduleNumber,
      resourceType: validType,
      academicYear: academicYear || undefined,
      slot: slot || undefined,
      uploaderId: userId,
      uploaderName: uploader.name || uploader.email,
      uploaderEmail: uploader.email,
      uploaderRegNo: uploader.regNo || '',
      dropboxPath,
      contentType: file.type,
      contentLength: file.size,
      fileFormat: fileFormat(file.type),
      status: 'DFT',
      visibility: 'UNP',
      deletedAt: null,
      currentVersion: 1,
      createdAt: now,
      updatedAt: now,
    };
    await db.collection<SecondaryResourceRecord>('resources').insertOne(record);

    return response(
      {
        id,
        source: 'mongodb-dropbox',
        fileUrl: resourceDownloadPath(id, 'PV', 'mongodb-dropbox'),
        createdAt: now,
        uploaderName: record.uploaderName,
        uploaderEmail: record.uploaderEmail,
        uploaderRegNo: record.uploaderRegNo,
        status: 'DFT',
      },
      201,
    );
  } catch (error) {
    console.error('MongoDB + Dropbox upload failed.', error);
    if (uploaded) {
      try {
        await getSecondaryDropbox().filesDeleteV2({ path: dropboxPath });
      } catch (cleanupError) {
        console.error('Unregistered Dropbox cleanup failed.', cleanupError);
      }
    }
    return response(
      { error: 'MongoDB + Dropbox upload could not be completed.' },
      502,
    );
  }
}
