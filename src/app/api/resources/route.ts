import { connection, NextResponse } from 'next/server';
import { getCanonicalUserId, getCollections } from '@/db/client';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import {
  canPerformResourceOperation,
  type ResourceStatus,
} from '@/lib/resource-access';
import { resourceDownloadPath } from '@/lib/resource-url';
import type { Resource } from '@/types';

const FILE_FORMATS: Record<string, Resource['fileFormat']> = {
  'application/pdf': 'pdf',
  'application/msword': 'docx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    'docx',
  'application/vnd.ms-powerpoint': 'pptx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    'pptx',
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/webp': 'image',
};
const RESOURCE_STATUSES = new Set<ResourceStatus>([
  'DFT',
  'PND',
  'APR',
  'REJ',
  'CHG',
  'WDR',
  'ARC',
  'DEL',
]);
const RESOURCE_TYPES: Resource['resourceType'][] = [
  'Notes',
  'PPT',
  'Tutorial Sheet',
  'PYQ',
];

function formatFileSize(size: number) {
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function noStoreHeaders() {
  return {
    'Cache-Control': 'private, no-store',
    'CDN-Cache-Control': 'no-store',
    'Cloudflare-CDN-Cache-Control': 'no-store',
  };
}

export async function GET(request: Request) {
  await connection();
  const headers = noStoreHeaders();
  try {
    const identity = await resolveRequesterIdentity(request);
    if (identity.kind === 'anonymous' || identity.kind === 'invalid') {
      return NextResponse.json(
        { error: 'A valid visitor identity is required.' },
        { status: 401, headers },
      );
    }

    const {
      resourceFiles,
      resourceCatalog,
      resourceReviewAssignments,
      resourceReviewEvents,
      users,
    } = await getCollections();

    const files = await resourceFiles
      .find({ deletedAt: null, status: { $ne: 'DEL' } })
      .sort({ createdAt: -1 })
      .toArray();

    if (files.length === 0) {
      return NextResponse.json([], { headers });
    }

    const resourceIds = files.map((f) => f.id);
    const [catalogs, assignments, reviewerRequests, feedbackEvents, userRows] =
      await Promise.all([
        resourceCatalog.find({ resourceId: { $in: resourceIds } }).toArray(),
        resourceReviewAssignments
          .find({
            resourceId: { $in: resourceIds },
            assignmentStatus: 'ACTIVE',
          })
          .toArray(),
        resourceReviewAssignments
          .find({
            resourceId: { $in: resourceIds },
            source: 'OWNER_REQUEST',
            invitationStatus: 'REQUESTED',
            assignmentStatus: 'CLOSED',
          })
          .toArray(),
        resourceReviewEvents
          .find({
            resourceId: { $in: resourceIds },
            eventType: { $in: ['REJECTED', 'CHANGES_REQUESTED', 'FLAGGED'] },
          })
          .sort({ createdAt: -1 })
          .toArray(),
        users
          .find({}, { projection: { _id: 1, id: 1, name: 1, email: 1 } })
          .toArray(),
      ]);

    const catalogByResource = new Map(catalogs.map((c) => [c.resourceId, c]));
    const userById = new Map(
      userRows.map((u) => [getCanonicalUserId(u), u]),
    );
    const activeByResource = new Map(
      assignments.map((a) => [
        a.resourceId,
        {
          ...a,
          reviewerName: userById.get(a.reviewerId)?.name ?? null,
        },
      ]),
    );
    const requestByResource = new Map(
      reviewerRequests.map((r) => [
        r.resourceId,
        {
          id: r.id,
          resourceId: r.resourceId,
          reviewerName: userById.get(r.reviewerId)?.name ?? null,
          reviewerEmail: userById.get(r.reviewerId)?.email ?? null,
        },
      ]),
    );
    const feedbackByResource = new Map<string, string>();
    for (const event of feedbackEvents) {
      if (event.comment && !feedbackByResource.has(event.resourceId)) {
        feedbackByResource.set(event.resourceId, event.comment);
      }
    }

    const resources: Resource[] = [];
    for (const record of files) {
      const catalog = catalogByResource.get(record.id);
      const uploader = userById.get(record.uploaderId);
      if (!catalog || !uploader) continue;

      const fileFormat = FILE_FORMATS[record.contentType];
      const status = RESOURCE_STATUSES.has(record.status)
        ? record.status
        : null;
      const resourceType = RESOURCE_TYPES.find(
        (candidate) => candidate === catalog.resourceType,
      );
      if (!fileFormat || !status || !resourceType) continue;

      const assignment = activeByResource.get(record.id);
      const activeReviewer =
        identity.kind === 'user' &&
        assignment?.reviewerId === identity.id &&
        assignment.resourceVersion === record.currentVersion;
      const canViewMetadata = canPerformResourceOperation(
        record,
        identity,
        'VM',
        { activeReviewer },
      );
      if (!canViewMetadata) continue;

      const canPreview = canPerformResourceOperation(
        record,
        identity,
        'PV',
        { activeReviewer },
      );
      const canDownload = canPerformResourceOperation(
        record,
        identity,
        'DW',
        { activeReviewer },
      );
      const canReview =
        status === 'PND' &&
        !record.deletedAt &&
        (activeReviewer ||
          (identity.kind === 'user' &&
            identity.role === 'admin' &&
            record.uploaderId !== identity.id));
      const canClaimReview = canPerformResourceOperation(
        record,
        identity,
        'CL',
        { hasActiveAssignment: Boolean(assignment) },
      );
      const canAssignReviewer = canPerformResourceOperation(
        record,
        identity,
        'AS',
        { hasActiveAssignment: Boolean(assignment) },
      );
      const isMine =
        identity.kind === 'user' && identity.id === record.uploaderId;
      const canManageReviewers =
        identity.kind === 'user' &&
        ['moderator', 'admin'].includes(identity.role) &&
        record.status === 'PND' &&
        record.uploaderId !== identity.id;
      const canRequestReviewer =
        isMine &&
        record.status === 'PND' &&
        !assignment &&
        !requestByResource.has(record.id);
      const reviewerRequest = requestByResource.get(record.id);

      resources.push({
        id: record.id,
        source: 'mongodb-b2',
        title: catalog.title,
        description: catalog.description ?? '',
        subjectId: catalog.subjectId,
        subjectCode: catalog.subjectCode,
        subjectName: catalog.subjectName,
        moduleNumber: catalog.moduleNumber,
        resourceType,
        academicYear: catalog.academicYear ?? undefined,
        slot: catalog.slot ?? undefined,
        uploaderName: uploader.name || uploader.email,
        uploaderRegNo: '',
        uploaderEmail: isMine || identity.kind === 'user' ? uploader.email : '',
        createdAt: record.createdAt.toISOString(),
        fileFormat,
        fileSize: formatFileSize(record.contentLength),
        fileUrl: resourceDownloadPath(record.id),
        downloadCount: 0,
        status,
        isVerified: status === 'APR' || status === 'ARC',
        isMine,
        moderatorNotes:
          isMine ||
          (identity.kind === 'user' &&
            ['moderator', 'admin'].includes(identity.role))
            ? feedbackByResource.get(record.id)
            : undefined,
        canPreview,
        canDownload,
        canReview,
        canClaimReview,
        canAssignReviewer,
        canManageReviewers,
        canRequestReviewer,
        hasPendingReviewerRequest: Boolean(reviewerRequest),
        pendingReviewerRequestId: canManageReviewers
          ? reviewerRequest?.id
          : undefined,
        pendingReviewerRequestName: canManageReviewers
          ? reviewerRequest?.reviewerName || reviewerRequest?.reviewerEmail || undefined
          : undefined,
        activeReviewerName: assignment?.reviewerName ?? undefined,
        currentVersion: record.currentVersion,
      });
    }

    return NextResponse.json(resources, { headers });
  } catch (error) {
    console.error('Resource catalog lookup failed.', error);
    return NextResponse.json(
      { error: 'Resource catalog is temporarily unavailable.' },
      { status: 503, headers },
    );
  }
}
