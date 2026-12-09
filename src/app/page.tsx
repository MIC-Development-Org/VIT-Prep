'use client';

import React, { useEffect, useState } from 'react';
import {
  UserRole,
  Subject,
  Resource,
  ModerationLog,
  ReviewInvitation,
  ResourceSourceFilter,
  UserReport,
} from '@/types';
import {
  INITIAL_RESOURCES,
  INITIAL_SUBJECTS,
} from '@/data/mockData';
import { Navbar } from '@/components/Navbar';
import { SemesterSelector } from '@/components/SemesterSelector';
import { SubjectView } from '@/components/SubjectView';
import { ResourcePreviewModal } from '@/components/ResourcePreviewModal';
import { UploadModal } from '@/components/UploadModal';
import { ModeratorQueue } from '@/components/ModeratorQueue';
import { ContributorDashboard } from '@/components/ContributorDashboard';
import { AdminCatalog } from '@/components/AdminCatalog';
import { ReportModal } from '@/components/ReportModal';
import { PYQAnalysisPreview } from '@/components/PYQAnalysisPreview';
import {
  isResourceId,
  resourceApiPath,
  resourceDownloadPath,
} from '@/lib/resource-url';

const RESOURCE_TYPES: Resource['resourceType'][] = [
  'Notes',
  'PPT',
  'Tutorial Sheet',
  'PYQ',
];
const RESOURCE_STATUSES: Resource['status'][] = [
  'DFT',
  'PND',
  'APR',
  'REJ',
  'CHG',
  'WDR',
  'ARC',
  'DEL',
];
const FILE_FORMATS: Resource['fileFormat'][] = ['pdf', 'pptx', 'docx', 'image'];

function isResource(value: unknown): value is Resource {
  if (!value || typeof value !== 'object') return false;
  const resource = value as Record<string, unknown>;
  return (
    typeof resource.id === 'string' &&
    isResourceId(resource.id) &&
    typeof resource.title === 'string' &&
    typeof resource.description === 'string' &&
    typeof resource.subjectId === 'string' &&
    typeof resource.subjectCode === 'string' &&
    typeof resource.subjectName === 'string' &&
    typeof resource.moduleNumber === 'number' &&
    RESOURCE_TYPES.some((candidate) => candidate === resource.resourceType) &&
    typeof resource.uploaderName === 'string' &&
    typeof resource.uploaderRegNo === 'string' &&
    typeof resource.uploaderEmail === 'string' &&
    typeof resource.createdAt === 'string' &&
    FILE_FORMATS.some((candidate) => candidate === resource.fileFormat) &&
    typeof resource.fileSize === 'string' &&
    typeof resource.fileUrl === 'string' &&
    typeof resource.downloadCount === 'number' &&
    RESOURCE_STATUSES.some((candidate) => candidate === resource.status) &&
    typeof resource.isVerified === 'boolean' &&
    (resource.source === undefined ||
      resource.source === 'mongodb-b2' ||
      resource.source === 'postgres-b2' ||
      resource.source === 'mongodb-dropbox') &&
    (resource.canPreview === undefined ||
      typeof resource.canPreview === 'boolean') &&
    (resource.canDownload === undefined ||
      typeof resource.canDownload === 'boolean') &&
    resource.fileUrl ===
      resourceDownloadPath(
        resource.id,
        'PV',
        resource.source === 'mongodb-dropbox'
          ? 'mongodb-dropbox'
          : 'mongodb-b2',
      )
  );
}

function isUserReport(value: unknown): value is UserReport {
  if (!value || typeof value !== 'object') return false;
  const report = value as Record<string, unknown>;
  return (
    typeof report.id === 'string' &&
    typeof report.resourceId === 'string' &&
    isResourceId(report.resourceId) &&
    typeof report.resourceTitle === 'string' &&
    ['INCORRECT_CONTENT', 'DUPLICATE', 'INAPPROPRIATE', 'WRONG_TAGGING'].includes(
      String(report.reason),
    ) &&
    typeof report.notes === 'string' &&
    typeof report.reportedBy === 'string' &&
    typeof report.timestamp === 'string' &&
    typeof report.resolved === 'boolean'
  );
}

function isModerationLog(value: unknown): value is ModerationLog {
  if (!value || typeof value !== 'object') return false;
  const log = value as Record<string, unknown>;
  return (
    typeof log.id === 'string' &&
    typeof log.resourceId === 'string' &&
    isResourceId(log.resourceId) &&
    typeof log.resourceTitle === 'string' &&
    typeof log.action === 'string' &&
    typeof log.moderatorName === 'string' &&
    typeof log.timestamp === 'string' &&
    (log.reason === undefined || typeof log.reason === 'string')
  );
}

async function fetchModerationLogs(): Promise<ModerationLog[]> {
  const response = await fetch('/api/moderation/events', { cache: 'no-store' });
  const result: unknown = await response.json();
  if (!response.ok || !Array.isArray(result) || !result.every(isModerationLog)) {
    throw new Error('Unable to load moderation history.');
  }
  return result;
}

export default function Home() {
  const [currentRole, setCurrentRole] = useState<UserRole | null>(null);
  const [currentUserName, setCurrentUserName] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'browse' | 'my-uploads' | 'moderator' | 'admin'>('browse');
  const [resourceSourceFilter, setResourceSourceFilter] =
    useState<ResourceSourceFilter>('all');

  const [subjects, setSubjects] = useState<Subject[]>(INITIAL_SUBJECTS);
  const [resources, setResources] = useState<Resource[]>(INITIAL_RESOURCES);
  const [accountLoadError, setAccountLoadError] = useState<string | null>(null);
  const [primaryResourceError, setPrimaryResourceError] =
    useState<string | null>(null);
  const [secondaryResourceError, setSecondaryResourceError] =
    useState<string | null>(null);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [moderationLogs, setModerationLogs] = useState<ModerationLog[]>([]);
  const [reports, setReports] = useState<UserReport[]>([]);
  const [reviewInvitations, setReviewInvitations] = useState<ReviewInvitation[]>([]);

  // Browsing State
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modals State
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadSubjectId, setUploadSubjectId] = useState<string | undefined>(undefined);
  const [uploadModuleNumber, setUploadModuleNumber] = useState<number | undefined>(undefined);
  const [previewResource, setPreviewResource] = useState<Resource | null>(null);
  const [reportingResource, setReportingResource] = useState<Resource | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/me', { cache: 'no-store' })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok || !result || typeof result !== 'object') {
          throw new Error('Unable to verify your account.');
        }
        const account = result as Record<string, unknown>;
        if (account.authenticated === true) {
          const role = account.role;
          if (
            role !== 'student' &&
            role !== 'contributor' &&
            role !== 'moderator' &&
            role !== 'admin'
          ) {
            throw new Error('Account has an invalid role.');
          }
          if (!active) return;
          setCurrentRole(role);
          setCurrentUserName(
            typeof account.name === 'string' ? account.name : null,
          );
        } else if (active) {
          setCurrentRole(null);
          setCurrentUserName(null);
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setAccountLoadError(
          error instanceof Error ? error.message : 'Unable to verify account.',
        );
      });

    fetch('/api/resources', { cache: 'no-store' })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok) {
          const message =
            result &&
            typeof result === 'object' &&
            'error' in result &&
            typeof result.error === 'string'
              ? result.error
              : 'Unable to load resources.';
          throw new Error(message);
        }
        if (!Array.isArray(result) || !result.every(isResource)) {
          throw new Error('Resource catalog returned invalid data.');
        }
        if (!active) return;
        setResources((previous) => [
          ...INITIAL_RESOURCES,
          ...previous.filter(
            (resource) => resource.source === 'mongodb-dropbox',
          ),
          ...result.map((resource) => ({
            ...resource,
            source: resource.source ?? 'mongodb-b2',
          })),
        ]);
        setPrimaryResourceError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setPrimaryResourceError(
          error instanceof Error
            ? error.message
            : 'Unable to load MongoDB + B2 resources.',
        );
      });

    fetch('/api/mongodb-dropbox/resources', { cache: 'no-store' })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok) {
          const message =
            result &&
            typeof result === 'object' &&
            'error' in result &&
            typeof result.error === 'string'
              ? result.error
              : 'Unable to load MongoDB + Dropbox resources.';
          throw new Error(message);
        }
        if (!Array.isArray(result) || !result.every(isResource)) {
          throw new Error('MongoDB + Dropbox catalog returned invalid data.');
        }
        if (!active) return;
        setResources((previous) => [
          ...previous.filter(
            (resource) => resource.source !== 'mongodb-dropbox',
          ),
          ...result,
        ]);
        setSecondaryResourceError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setSecondaryResourceError(
          error instanceof Error
            ? error.message
            : 'Unable to load MongoDB + Dropbox resources.',
        );
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!currentRole) return;
    let active = true;
    fetch('/api/review-invitations', { cache: 'no-store' })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok || !Array.isArray(result)) {
          throw new Error('Unable to load review invitations.');
        }
        if (active) setReviewInvitations(result as ReviewInvitation[]);
      })
      .catch((error: unknown) => {
        if (active) {
          setModerationError(
            error instanceof Error
              ? error.message
              : 'Unable to load review invitations.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [currentRole]);

  useEffect(() => {
    if (currentRole !== 'moderator' && currentRole !== 'admin') {
      return;
    }
    let active = true;
    fetch('/api/reports', { cache: 'no-store' })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok || !Array.isArray(result) || !result.every(isUserReport)) {
          throw new Error('Unable to load reported resources.');
        }
        if (active) setReports(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setModerationError(
            error instanceof Error
              ? error.message
              : 'Unable to load reported resources.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [currentRole]);

  useEffect(() => {
    if (currentRole !== 'moderator' && currentRole !== 'admin') return;
    let active = true;
    fetchModerationLogs()
      .then((logs) => {
        if (active) setModerationLogs(logs);
      })
      .catch((error: unknown) => {
        if (active) {
          setModerationError(
            error instanceof Error
              ? error.message
              : 'Unable to load moderation history.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [currentRole]);

  const pendingReviewCount = resources.filter((r) => r.status === 'PND').length;
  const myUploadsCount = resources.filter((r) => r.isMine).length;

  const refreshResources = async () => {
    const [legacyResult, secondaryResult] = await Promise.allSettled([
      fetch('/api/resources', { cache: 'no-store' }).then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok || !Array.isArray(result) || !result.every(isResource)) {
          throw new Error('Unable to refresh MongoDB + B2 resources.');
        }
        return result;
      }),
      fetch('/api/mongodb-dropbox/resources', { cache: 'no-store' }).then(
        async (response) => {
          const result: unknown = await response.json();
          if (!response.ok || !Array.isArray(result) || !result.every(isResource)) {
            throw new Error('Unable to refresh MongoDB + Dropbox resources.');
          }
          return result;
        },
      ),
    ]);
    setResources((previous) => [
      ...INITIAL_RESOURCES,
      ...(legacyResult.status === 'fulfilled'
        ? previous.filter(
            (resource) => resource.source === 'mongodb-dropbox',
          )
        : previous.filter(
            (resource) =>             resource.source === 'mongodb-b2' ||
            resource.source === 'postgres-b2' ||
              resource.source === 's3',
          )),
      ...(legacyResult.status === 'fulfilled'
        ? legacyResult.value.map((resource) => ({
            ...resource,
            source: 'mongodb-b2' as const,
          }))
        : []),
      ...(secondaryResult.status === 'fulfilled'
        ? secondaryResult.value
        : previous.filter(
            (resource) => resource.source === 'mongodb-dropbox',
          )),
    ]);
    setPrimaryResourceError(
      legacyResult.status === 'rejected'
        ? legacyResult.reason instanceof Error
          ? legacyResult.reason.message
          : 'MongoDB + B2 resources are temporarily unavailable.'
        : null,
    );
    setSecondaryResourceError(
      secondaryResult.status === 'rejected'
        ? secondaryResult.reason instanceof Error
          ? secondaryResult.reason.message
          : 'MongoDB + Dropbox resources are temporarily unavailable.'
        : null,
    );
  };

  const refreshModerationLogs = async () => {
    try {
      setModerationLogs(await fetchModerationLogs());
    } catch (error) {
      setModerationError(
        error instanceof Error
          ? error.message
          : 'Unable to refresh moderation history.',
      );
    }
  };

  // Handlers for Upload
  const handleUploadSuccess = (newResource: Resource) => {
    setResources((prev) => [
      { ...newResource, source: newResource.source ?? 'mongodb-b2' },
      ...prev,
    ]);
    alert(`Draft saved: "${newResource.title}". Submit it for review from My Uploads when ready.`);
  };

  const handleSubmitForReview = async (resourceId: string) => {
    try {
      await persistResourceAction(resourceId, 'submit');
      setResources((previous) =>
        previous.map((resource) =>
          resource.id === resourceId
            ? { ...resource, status: 'PND', canPreview: true }
            : resource,
        ),
      );
    } catch (error) {
      setModerationError(
        error instanceof Error ? error.message : 'Unable to submit draft.',
      );
    }
  };

  const handleClaimReview = async (resourceId: string) => {
    try {
      const response = await fetch(`/api/resources/${resourceId}/reviewers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'claim' }),
      });
      if (!response.ok) {
        const result: unknown = await response.json();
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to claim this review.';
        throw new Error(message);
      }
      setResources((previous) =>
        previous.map((resource) =>
          resource.id === resourceId
            ? {
                ...resource,
                canClaimReview: false,
                canReview: true,
                canPreview: true,
                canDownload: false,
              }
            : resource,
        ),
      );
    } catch (error) {
      setModerationError(
        error instanceof Error ? error.message : 'Unable to claim review.',
      );
    }
  };

  const handleReviewInvitation = async (
    invitation: ReviewInvitation,
    action: 'accept' | 'decline',
  ) => {
    try {
      const response = await fetch(
        `/api/resources/${invitation.resourceId}/reviewers`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, assignmentId: invitation.id }),
        },
      );
      if (!response.ok) {
        const result: unknown = await response.json();
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to update review invitation.';
        throw new Error(message);
      }
      setReviewInvitations((previous) =>
        previous.filter((item) => item.id !== invitation.id),
      );
      if (action === 'accept') {
        await refreshResources();
      }
    } catch (error) {
      setModerationError(
        error instanceof Error
          ? error.message
          : 'Unable to update review invitation.',
      );
    }
  };

  const handleAssignReviewer = async (
    resourceId: string,
    email: string,
    reassign: boolean,
  ) => {
    try {
      const response = await fetch(`/api/resources/${resourceId}/reviewers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: reassign ? 'reassign' : 'assign',
          email,
        }),
      });
      if (!response.ok) {
        const result: unknown = await response.json();
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to assign reviewer.';
        throw new Error(message);
      }
      await refreshResources();
    } catch (error) {
      setModerationError(
        error instanceof Error ? error.message : 'Unable to assign reviewer.',
      );
    }
  };

  const handleRequestReviewer = async (resourceId: string, email: string) => {
    try {
      const response = await fetch(`/api/resources/${resourceId}/reviewers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request', email }),
      });
      if (!response.ok) {
        const result: unknown = await response.json();
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to request a reviewer.';
        throw new Error(message);
      }
      await refreshResources();
    } catch (error) {
      setModerationError(
        error instanceof Error ? error.message : 'Unable to request a reviewer.',
      );
    }
  };

  const handleReplaceFile = async (resourceId: string, file: File) => {
    try {
      const formData = new FormData();
      formData.set('file', file);
      const resource = resources.find((item) => item.id === resourceId);
      const base =
        resource?.source === 'mongodb-dropbox'
          ? `/api/mongodb-dropbox/resources/${resourceId}/file`
          : `/api/resources/${resourceId}/file`;
      const response = await fetch(base, {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) {
        const result: unknown = await response.json();
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to replace the resource file.';
        throw new Error(message);
      }
      await refreshResources();
    } catch (error) {
      setModerationError(
        error instanceof Error
          ? error.message
          : 'Unable to replace the resource file.',
      );
    }
  };

  const handleApproveReviewerRequest = async (
    resourceId: string,
    assignmentId: string,
  ) => {
    try {
      const response = await fetch(`/api/resources/${resourceId}/reviewers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve-request', assignmentId }),
      });
      if (!response.ok) {
        const result: unknown = await response.json();
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to approve reviewer request.';
        throw new Error(message);
      }
      await refreshResources();
    } catch (error) {
      setModerationError(
        error instanceof Error
          ? error.message
          : 'Unable to approve reviewer request.',
      );
    }
  };

  const handleOpenUploadForSubject = (subject: Subject, moduleNumber: number) => {
    setUploadSubjectId(subject.id);
    setUploadModuleNumber(moduleNumber);
    setIsUploadOpen(true);
  };

  const persistResourceAction = async (resourceId: string, action: string, comment?: string) => {
    if (!isResourceId(resourceId)) return;
    const resource = resources.find((item) => item.id === resourceId);
    const response = await fetch(
      resourceApiPath(
        {
          source:
            resource?.source === 'mongodb-dropbox'
              ? 'mongodb-dropbox'
              : 'mongodb-b2',
          resourceId,
        },
        '',
      ),
      {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...(comment ? { comment } : {}) }),
      },
    );
    const result: unknown = await response.json();
    if (!response.ok) {
      const message =
        result &&
        typeof result === 'object' &&
        'error' in result &&
        typeof result.error === 'string'
          ? result.error
          : 'Unable to update resource status.';
      throw new Error(message);
    }
  };

  // Handlers for Moderation
  const handleApprove = async (resourceId: string, moderatorNotes?: string) => {
    const res = resources.find((r) => r.id === resourceId);
    if (!res) return;
    try {
      await persistResourceAction(resourceId, 'approve', moderatorNotes);
      setModerationError(null);
    } catch (error) {
      setModerationError(
        error instanceof Error
          ? error.message
          : 'Unable to approve resource.',
      );
      return;
    }

    setResources((prev) =>
      prev.map((r) =>
        r.id === resourceId
          ? {
              ...r,
              status: 'APR',
              isVerified: true,
              verifiedBy: 'MIC Moderator Lead',
              verifiedAt: new Date().toISOString(),
              moderatorNotes,
            }
          : r
      )
    );

    await refreshModerationLogs();
  };

  const handleReject = async (resourceId: string, reason: string) => {
    const res = resources.find((r) => r.id === resourceId);
    if (!res) return;
    try {
      await persistResourceAction(resourceId, 'reject', reason);
      setModerationError(null);
    } catch (error) {
      setModerationError(
        error instanceof Error
          ? error.message
          : 'Unable to reject resource.',
      );
      return;
    }

    setResources((prev) =>
      prev.map((r) =>
        r.id === resourceId
          ? {
              ...r,
              status: 'REJ',
              isVerified: false,
              moderatorNotes: reason,
            }
          : r
      )
    );

    await refreshModerationLogs();
  };

  const handleRequestChanges = async (resourceId: string, notes: string) => {
    const res = resources.find((r) => r.id === resourceId);
    if (!res) return;
    try {
      await persistResourceAction(resourceId, 'request-changes', notes);
      setModerationError(null);
    } catch (error) {
      setModerationError(
        error instanceof Error
          ? error.message
          : 'Unable to update resource status.',
      );
      return;
    }

    setResources((prev) =>
      prev.map((r) =>
        r.id === resourceId
          ? {
              ...r,
              status: 'CHG',
              moderatorNotes: notes,
            }
          : r
      )
    );

    await refreshModerationLogs();
  };

  // Handlers for Admin
  const handleAddSubject = (newSubject: Subject) => {
    setSubjects((prev) => [...prev, newSubject]);
  };

  const handleDeleteSubject = (subjectId: string) => {
    setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
  };

  // Handlers for Reports
  const handleSubmitReport = async (
    resource: Resource,
    reason: UserReport['reason'],
    notes: string,
  ) => {
    const base =
      resource.source === 'mongodb-dropbox'
        ? `/api/mongodb-dropbox/resources/${resource.id}/reports`
        : `/api/resources/${resource.id}/reports`;
    const response = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason, notes }),
    });
    const rawResult: unknown = await response.json();
    const result =
      rawResult && typeof rawResult === 'object'
        ? (rawResult as Record<string, unknown>)
        : null;
    if (
      !response.ok ||
      !result ||
      typeof result.id !== 'string' ||
      typeof result.createdAt !== 'string'
    ) {
      const message =
        result &&
        typeof result.error === 'string'
          ? result.error
          : 'Unable to submit report.';
      throw new Error(message);
    }
    const reportId = result.id;
    const createdAt = result.createdAt;
    if (currentRole === 'moderator' || currentRole === 'admin') {
      setReports((previous) => [
        {
          id: reportId,
          resourceId: resource.id,
          resourceTitle: resource.title,
          reason,
          notes: notes.trim(),
          reportedBy: 'You',
          timestamp: createdAt,
          resolved: false,
        },
        ...previous,
      ]);
    }
    setModerationError(null);
  };

  const handleResolveReport = async (reportId: string) => {
    try {
      const report = reports.find((item) => item.id === reportId);
      const response = await fetch(
        report?.source === 'mongodb-dropbox'
          ? `/api/mongodb-dropbox/reports/${reportId}`
          : `/api/reports/${reportId}`,
        {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resolve' }),
        },
      );
      const result: unknown = await response.json();
      if (!response.ok) {
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to resolve report.';
        throw new Error(message);
      }
      setReports((previous) =>
        previous.map((report) =>
          report.id === reportId ? { ...report, resolved: true } : report,
        ),
      );
      setModerationError(null);
    } catch (error) {
      setModerationError(
        error instanceof Error ? error.message : 'Unable to resolve report.',
      );
    }
  };

  const handleFlagReport = async (reportId: string) => {
    try {
      const report = reports.find((item) => item.id === reportId);
      const response = await fetch(
        report?.source === 'mongodb-dropbox'
          ? `/api/mongodb-dropbox/reports/${reportId}`
          : `/api/reports/${reportId}`,
        {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'flag' }),
        },
      );
      const result: unknown = await response.json();
      if (!response.ok) {
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to flag resource.';
        throw new Error(message);
      }
      setReports((previous) =>
        previous.map((report) =>
          report.id === reportId ? { ...report, resolved: true } : report,
        ),
      );
      await refreshResources();
      setModerationError(null);
    } catch (error) {
      setModerationError(
        error instanceof Error ? error.message : 'Unable to flag resource.',
      );
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar
        currentRole={currentRole}
        currentUserName={currentUserName}
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          if (tab === 'browse') {
            setSelectedSubject(null);
          }
        }}
        onOpenUpload={() => {
          setUploadSubjectId(undefined);
          setUploadModuleNumber(undefined);
          setIsUploadOpen(true);
        }}
        pendingReviewCount={pendingReviewCount}
        myUploadsCount={myUploadsCount}
        onOpenSearch={() => {
          setActiveTab('browse');
          setSelectedSubject(null);
          const searchInput = document.querySelector('input[type="text"]') as HTMLInputElement;
          if (searchInput) searchInput.focus();
        }}
      />

      {/* Main Container */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
        {(accountLoadError ||
          primaryResourceError ||
          secondaryResourceError ||
          moderationError) && (
          <div
            className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
            role="alert"
          >
            {[
              accountLoadError,
              primaryResourceError &&
                `MongoDB + B2: ${primaryResourceError}`,
              secondaryResourceError &&
                `MongoDB + Dropbox: ${secondaryResourceError}`,
              moderationError,
            ]
              .filter(Boolean)
              .join(' ')}
          </div>
        )}
        {/* VIEW 1: BROWSE / COURSE EXPLORER */}
        {activeTab === 'browse' && (
          <>
            {selectedSubject ? (
              <div className="space-y-6">
                <SubjectView
                  subject={selectedSubject}
                  resources={resources}
                  resourceSourceFilter={resourceSourceFilter}
                  onBack={() => setSelectedSubject(null)}
                  onPreviewResource={setPreviewResource}
                  onReportResource={setReportingResource}
                  onOpenUploadForSubject={handleOpenUploadForSubject}
                />

                {/* AI PYQ Analysis Preview Component (Phase 2/3) */}
                <PYQAnalysisPreview subjectCode={selectedSubject.code} />
              </div>
            ) : (
              <SemesterSelector
                subjects={subjects}
                resources={resources}
                resourceSourceFilter={resourceSourceFilter}
                onResourceSourceFilterChange={setResourceSourceFilter}
                onSelectSubject={(subj) => setSelectedSubject(subj)}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
              />
            )}
          </>
        )}

        {/* VIEW 2: CONTRIBUTOR DASHBOARD */}
        {activeTab === 'my-uploads' && currentRole && (
          <ContributorDashboard
            resources={resources}
            onOpenUpload={() => setIsUploadOpen(true)}
            onPreviewResource={setPreviewResource}
            onSubmitForReview={handleSubmitForReview}
            invitations={reviewInvitations}
            onRespondToInvitation={handleReviewInvitation}
            onRequestReviewer={handleRequestReviewer}
            onReplaceFile={handleReplaceFile}
          />
        )}

        {/* VIEW 3: MODERATOR REVIEW QUEUE */}
        {activeTab === 'moderator' &&
          (currentRole === 'moderator' || currentRole === 'admin') && (
          <ModeratorQueue
            resources={resources}
            moderationLogs={moderationLogs}
            reports={reports}
            onApprove={handleApprove}
            onReject={handleReject}
            onRequestChanges={handleRequestChanges}
            onPreviewResource={setPreviewResource}
            onResolveReport={handleResolveReport}
            onFlagReport={handleFlagReport}
            onClaimReview={handleClaimReview}
            onAssignReviewer={handleAssignReviewer}
            onApproveReviewerRequest={handleApproveReviewerRequest}
          />
        )}

        {/* VIEW 4: ADMIN CATALOG & ROLES */}
        {activeTab === 'admin' && currentRole === 'admin' && (
          <AdminCatalog
            subjects={subjects}
            onAddSubject={handleAddSubject}
            onDeleteSubject={handleDeleteSubject}
          />
        )}
      </main>

      {/* MODALS */}
      {/* 1. Upload Modal */}
      <UploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        subjects={subjects}
        initialSubjectId={uploadSubjectId}
        initialModuleNumber={uploadModuleNumber}
        onUploadSuccess={handleUploadSuccess}
      />

      {/* 2. Resource In-Browser Preview Modal */}
      <ResourcePreviewModal
        resource={previewResource}
        onClose={() => setPreviewResource(null)}
        onDownload={(res) => {
          if (isResourceId(res.id)) {
            window.open(
              resourceDownloadPath(
                res.id,
                'DW',
                res.source === 'mongodb-dropbox'
                  ? 'mongodb-dropbox'
                  : 'mongodb-b2',
              ),
              '_blank',
              'noopener,noreferrer',
            );
          }
        }}
      />

      {/* 3. Report Resource Modal */}
      <ReportModal
        resource={reportingResource}
        onClose={() => setReportingResource(null)}
        onSubmitReport={handleSubmitReport}
      />

      {/* Footer */}
      <footer className="mt-16 border-t border-slate-200 bg-white py-8 text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900">VITPrep</span>
            <span>&bull;</span>
            <span>Built by MIC Development Department &bull; Team 3</span>
            <span>&bull;</span>
            <span>AY 2026&ndash;27</span>
          </div>
          <span>WCAG 2.1 AA Compliant</span>
        </div>
      </footer>
    </div>
  );
}
