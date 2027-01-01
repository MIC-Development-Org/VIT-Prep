import { NextResponse } from 'next/server';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { getSecondaryDb } from '@/lib/secondary-backends';
import { resourceDownloadPath } from '@/lib/resource-url';
import type { SecondaryResourceRecord } from '@/lib/secondary-resource-types';
import type { Resource } from '@/types';
import type { RequesterIdentity } from '@/lib/resource-access';
import { connection } from 'next/server';

function headers() {
  return {
    'Cache-Control': 'private, no-store',
    'CDN-Cache-Control': 'no-store',
    'Cloudflare-CDN-Cache-Control': 'no-store',
  };
}

function canView(record: SecondaryResourceRecord, identity: RequesterIdentity) {
  if (record.deletedAt) return false;
  if (record.status === 'APR' || record.status === 'ARC') {
    return record.visibility === 'PUB';
  }
  if (identity.kind !== 'user') return false;
  if (record.uploaderId === identity.id) return true;
  if (identity.role === 'admin') return true;
  if (
    identity.role === 'moderator' &&
    ['PND', 'REJ', 'CHG', 'WDR'].includes(record.status)
  ) {
    return true;
  }
  return (
    record.status === 'PND' &&
    record.activeReviewerId === identity.id
  );
}

export async function GET(request: Request) {
  await connection();
  let identity;
  try {
    identity = await resolveRequesterIdentity(request);
  } catch (error) {
    console.error('Secondary catalog identity lookup failed.', error);
    return NextResponse.json(
      { error: 'Authentication is temporarily unavailable.' },
      { status: 503, headers: headers() },
    );
  }
  if (identity.kind === 'anonymous' || identity.kind === 'invalid') {
    return NextResponse.json(
      { error: 'A valid visitor identity is required.' },
      { status: 401, headers: headers() },
    );
  }

  try {
    const db = await getSecondaryDb();
    const records = await db
      .collection<SecondaryResourceRecord>('resources')
      .find({ deletedAt: null })
      .sort({ createdAt: -1 })
      .toArray();

    const resources: Resource[] = records
      .filter((record) => canView(record, identity))
      .map((record) => {
        const isMine = identity.kind === 'user' && record.uploaderId === identity.id;
        const published =
          record.status === 'APR' || record.status === 'ARC';
        const canPreview =
          published ||
          isMine ||
          identity.kind === 'user' &&
            (identity.role === 'admin' ||
              record.activeReviewerId === identity.id);
        const canDownload =
          published ||
          identity.kind === 'user' &&
            (identity.role === 'admin' ||
              (isMine && record.status === 'DFT'));
        return {
          id: record._id,
          title: record.title,
          description: record.description,
          subjectId: record.subjectId,
          subjectCode: record.subjectCode,
          subjectName: record.subjectName,
          moduleNumber: record.moduleNumber,
          resourceType: record.resourceType,
          academicYear: record.academicYear,
          slot: record.slot,
          uploaderName: record.uploaderName,
          uploaderRegNo: record.uploaderRegNo,
          uploaderEmail: isMine || identity.kind === 'user'
            ? record.uploaderEmail
            : '',
          createdAt: record.createdAt,
          fileFormat: record.fileFormat,
          fileSize: `${(record.contentLength / (1024 * 1024)).toFixed(1)} MB`,
          fileUrl: resourceDownloadPath(record._id, 'PV', 'mongodb-dropbox'),
          downloadCount: 0,
          status: record.status,
          isVerified: record.status === 'APR' || record.status === 'ARC',
          isMine,
          canPreview,
          canDownload,
          canReview:
            identity.kind === 'user' &&
            record.status === 'PND' &&
            record.uploaderId !== identity.id &&
            (identity.role === 'admin' ||
              identity.role === 'moderator' ||
              record.activeReviewerId === identity.id),
          source: 'mongodb-dropbox',
          currentVersion: record.currentVersion,
          activeReviewerName: record.activeReviewerName,
          moderatorNotes: isMine ||
            (identity.kind === 'user' &&
              ['moderator', 'admin'].includes(identity.role))
            ? record.moderatorNotes
            : undefined,
        };
      });

    return NextResponse.json(resources, { headers: headers() });
  } catch (error) {
    console.error('MongoDB secondary catalog lookup failed.', error);
    return NextResponse.json(
      { error: 'MongoDB + Dropbox catalog is temporarily unavailable.' },
      { status: 503, headers: headers() },
    );
  }
}
