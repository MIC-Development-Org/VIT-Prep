import { and, desc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import {
  resourceCatalog,
  resourceFiles,
  resourceReviewAssignments,
  resourceReviewEvents,
  users,
} from '@/db/schema';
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

    const records = await getDb()
      .select({
        id: resourceFiles.id,
        uploaderId: resourceFiles.uploaderId,
        contentType: resourceFiles.contentType,
        contentLength: resourceFiles.contentLength,
        status: resourceFiles.status,
        visibility: resourceFiles.visibility,
        deletedAt: resourceFiles.deletedAt,
        currentVersion: resourceFiles.currentVersion,
        createdAt: resourceFiles.createdAt,
        title: resourceCatalog.title,
        description: resourceCatalog.description,
        subjectId: resourceCatalog.subjectId,
        subjectCode: resourceCatalog.subjectCode,
        subjectName: resourceCatalog.subjectName,
        moduleNumber: resourceCatalog.moduleNumber,
        resourceType: resourceCatalog.resourceType,
        academicYear: resourceCatalog.academicYear,
        slot: resourceCatalog.slot,
        uploaderName: users.name,
        uploaderEmail: users.email,
      })
      .from(resourceFiles)
      .innerJoin(
        resourceCatalog,
        eq(resourceCatalog.resourceId, resourceFiles.id),
      )
      .innerJoin(users, eq(users.id, resourceFiles.uploaderId))
      .where(and(isNull(resourceFiles.deletedAt), ne(resourceFiles.status, 'DEL')))
      .orderBy(desc(resourceFiles.createdAt));

    if (records.length === 0) {
      return NextResponse.json([], { headers });
    }
    const assignments = await getDb()
      .select({
        resourceId: resourceReviewAssignments.resourceId,
        reviewerId: resourceReviewAssignments.reviewerId,
        resourceVersion: resourceReviewAssignments.resourceVersion,
        reviewerName: users.name,
      })
      .from(resourceReviewAssignments)
      .innerJoin(users, eq(users.id, resourceReviewAssignments.reviewerId))
      .where(
        and(
          inArray(
            resourceReviewAssignments.resourceId,
            records.map((record) => record.id),
          ),
          eq(resourceReviewAssignments.assignmentStatus, 'ACTIVE'),
        ),
      );
    const activeByResource = new Map(
      assignments.map((assignment) => [assignment.resourceId, assignment]),
    );
    const reviewerRequests = await getDb()
      .select({
        id: resourceReviewAssignments.id,
        resourceId: resourceReviewAssignments.resourceId,
        reviewerName: users.name,
        reviewerEmail: users.email,
      })
      .from(resourceReviewAssignments)
      .innerJoin(users, eq(users.id, resourceReviewAssignments.reviewerId))
      .where(
        and(
          inArray(
            resourceReviewAssignments.resourceId,
            records.map((record) => record.id),
          ),
          eq(resourceReviewAssignments.source, 'OWNER_REQUEST'),
          eq(resourceReviewAssignments.invitationStatus, 'REQUESTED'),
          eq(resourceReviewAssignments.assignmentStatus, 'CLOSED'),
        ),
      );
    const requestByResource = new Map(
      reviewerRequests.map((reviewRequest) => [
        reviewRequest.resourceId,
        reviewRequest,
      ]),
    );
    const feedbackEvents = await getDb()
      .select({
        resourceId: resourceReviewEvents.resourceId,
        eventType: resourceReviewEvents.eventType,
        comment: resourceReviewEvents.comment,
      })
      .from(resourceReviewEvents)
      .where(
        and(
          inArray(
            resourceReviewEvents.resourceId,
            records.map((record) => record.id),
          ),
          inArray(resourceReviewEvents.eventType, [
            'REJECTED',
            'CHANGES_REQUESTED',
            'FLAGGED',
          ]),
        ),
      )
      .orderBy(desc(resourceReviewEvents.createdAt));
    const feedbackByResource = new Map<string, string>();
    for (const event of feedbackEvents) {
      if (event.comment && !feedbackByResource.has(event.resourceId)) {
        feedbackByResource.set(event.resourceId, event.comment);
      }
    }

    const resources: Resource[] = [];
    for (const record of records) {
      const fileFormat = FILE_FORMATS[record.contentType];
      const status = RESOURCE_STATUSES.has(record.status as ResourceStatus)
        ? (record.status as ResourceStatus)
        : null;
      const resourceType = RESOURCE_TYPES.find(
        (candidate) => candidate === record.resourceType,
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
        title: record.title,
        description: record.description ?? '',
        subjectId: record.subjectId,
        subjectCode: record.subjectCode,
        subjectName: record.subjectName,
        moduleNumber: record.moduleNumber,
        resourceType,
        academicYear: record.academicYear ?? undefined,
        slot: record.slot ?? undefined,
        uploaderName: record.uploaderName || record.uploaderEmail,
        uploaderRegNo: '',
        uploaderEmail: isMine || identity.kind === 'user' ? record.uploaderEmail : '',
        createdAt: record.createdAt.toISOString(),
        fileFormat,
        fileSize: formatFileSize(record.contentLength),
        fileUrl: resourceDownloadPath(record.id),
        downloadCount: 0,
        status,
        isVerified: status === 'APR' || status === 'ARC',
        isMine,
        moderatorNotes:
          (isMine ||
            (identity.kind === 'user' &&
              ['moderator', 'admin'].includes(identity.role)))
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
          ? reviewerRequest?.reviewerName || reviewerRequest?.reviewerEmail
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
