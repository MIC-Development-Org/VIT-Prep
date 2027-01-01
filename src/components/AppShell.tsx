'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/navigation';
import {
  UserRole,
  Subject,
  Resource,
  ModerationLog,
  ReviewInvitation,
  UserReport,
} from '@/types';
import { useTheme } from '@/lib/use-theme';
import { INITIAL_SUBJECTS } from '@/data/mockData';
import { Navbar } from '@/components/Navbar';
import { SemesterSelector } from '@/components/SemesterSelector';
import { SubjectView } from '@/components/SubjectView';
import { ResourcePreviewModal } from '@/components/ResourcePreviewModal';
import { UploadModal } from '@/components/UploadModal';
import { ReportModal } from '@/components/ReportModal';
import {
  isResourceId,
  resourceApiPath,
  resourceDownloadPath,
} from '@/lib/resource-url';
import { ContributorDashboard } from '@/components/ContributorDashboard';
import { ModeratorQueue } from '@/components/ModeratorQueue';
import { AdminCatalog } from '@/components/AdminCatalog';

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
const FILE_FORMATS: Resource['fileFormat'][] = [
  'pdf',
  'doc',
  'docx',
  'ppt',
  'pptx',
  'xls',
  'xlsx',
  'odt',
  'odp',
  'ods',
  'image',
];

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

interface AppShellProps {
  initialSubject?: Subject | null;
}

export function AppShell({ initialSubject = null }: AppShellProps) {
  const router = useRouter();
  const [currentRole, setCurrentRole] = useState<UserRole | null>(null);
  const [currentUserName, setCurrentUserName] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'browse' | 'my-uploads' | 'moderator' | 'admin'>('browse');
  const [theme, handleToggleTheme] = useTheme();
  const [searchQuery, setSearchQuery] = useState('');

  const [subjects, setSubjects] = useState<Subject[]>(INITIAL_SUBJECTS);
  const [resources, setResources] = useState<Resource[]>([]);
  const [accountLoadError, setAccountLoadError] = useState<string | null>(null);
  const [primaryResourceError, setPrimaryResourceError] =
    useState<string | null>(null);
  const [secondaryResourceError, setSecondaryResourceError] =
    useState<string | null>(null);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [moderationLogs, setModerationLogs] = useState<ModerationLog[]>([]);
  const [reports, setReports] = useState<UserReport[]>([]);
  const [reviewInvitations, setReviewInvitations] = useState<ReviewInvitation[]>([]);

  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(
    initialSubject,
  );
  const [previewResource, setPreviewResource] = useState<Resource | null>(null);
  const [reportTargetResource, setReportTargetResource] = useState<Resource | null>(null);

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
      { ...newResource, source: newResource.source ?? 'mongodb-dropbox' },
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

  const handleDeleteDraft = async (resourceId: string) => {
    try {
      const resource = resources.find((item) => item.id === resourceId);
      if (!resource || resource.status !== 'DFT' || !resource.isMine) {
        throw new Error('Only your drafts can be deleted.');
      }
      const endpoint =
        resource.source === 'mongodb-dropbox'
          ? `/api/mongodb-dropbox/resources/${resourceId}`
          : `/api/resources/${resourceId}`;
      const response = await fetch(endpoint, { method: 'DELETE' });
      if (!response.ok) {
        const result: unknown = await response.json();
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to delete the draft and its uploaded file.';
        throw new Error(message);
      }
      setResources((previous) =>
        previous.filter((resourceItem) => resourceItem.id !== resourceId),
      );
      await refreshResources();
    } catch (error) {
      setModerationError(
        error instanceof Error
          ? error.message
          : 'Unable to delete the draft and its uploaded file.',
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

  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadInitSubjectId, setUploadInitSubjectId] = useState<string | undefined>(undefined);
  const [uploadInitModule, setUploadInitModule] = useState<number | undefined>(undefined);

  const [isQuickJumpOpen, setIsQuickJumpOpen] = useState(false);
  const [quickJumpQuery, setQuickJumpQuery] = useState('');
  const [activeQuickJumpIndex, setActiveQuickJumpIndex] = useState(0);
  const quickJumpInputRef = useRef<HTMLInputElement>(null);
  const quickJumpOptionRefs = useRef<Array<HTMLDivElement | null>>([]);

  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    void Promise.resolve().then(() => {
      try {
        const savedPins = localStorage.getItem('vitprep_pinned_subjects');
        if (savedPins) setPinnedIds(JSON.parse(savedPins));
        const savedRecents = localStorage.getItem('vitprep_recent_subjects');
        if (savedRecents) setRecentIds(JSON.parse(savedRecents));
      } catch {
        // Ignore storage failures
      }
    });
  }, []);

  const handleToggleBookmark = (subjectId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPinnedIds((prev) => {
      const next = prev.includes(subjectId)
        ? prev.filter((id) => id !== subjectId)
        : [subjectId, ...prev];
      try {
        localStorage.setItem('vitprep_pinned_subjects', JSON.stringify(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  };

  const handleClearRecent = () => {
    setRecentIds([]);
    try {
      localStorage.removeItem('vitprep_recent_subjects');
    } catch {
      // Ignore storage failures
    }
  };

  const closeQuickJump = useCallback(() => {
    setIsQuickJumpOpen(false);
    setQuickJumpQuery('');
    setActiveQuickJumpIndex(0);
  }, [setActiveQuickJumpIndex, setIsQuickJumpOpen, setQuickJumpQuery]);

  const handleSelectSubject = useCallback((subject: Subject) => {
    setSelectedSubject(subject);
    router.push(`/subject/${encodeURIComponent(subject.code.toUpperCase())}`);
    setRecentIds((prev) => {
      const next = [subject.id, ...prev.filter((id) => id !== subject.id)].slice(0, 4);
      try {
        localStorage.setItem('vitprep_recent_subjects', JSON.stringify(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [router]);

  const recentSubjects = useMemo(() => {
    return recentIds
      .map((id) => subjects.find((s) => s.id === id))
      .filter((s): s is Subject => Boolean(s));
  }, [recentIds, subjects]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        const target = e.target;
        const isEditing =
          target instanceof HTMLElement &&
          (target.isContentEditable ||
            target instanceof HTMLInputElement ||
            target instanceof HTMLTextAreaElement ||
            target instanceof HTMLSelectElement);
        if (isEditing && target !== quickJumpInputRef.current) return;
        e.preventDefault();
        if (isQuickJumpOpen) {
          closeQuickJump();
        } else {
          setQuickJumpQuery('');
          setActiveQuickJumpIndex(0);
          setIsQuickJumpOpen(true);
        }
      } else if (e.key === 'Escape' && isQuickJumpOpen) {
        closeQuickJump();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeQuickJump, isQuickJumpOpen]);

  useEffect(() => {
    if (!isQuickJumpOpen) return;
    const frame = requestAnimationFrame(() => quickJumpInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isQuickJumpOpen]);

  const handleOpenUpload = () => {
    setUploadInitSubjectId(undefined);
    setUploadInitModule(undefined);
    setIsUploadModalOpen(true);
  };

  const handleOpenUploadForSubject = (subject: Subject, moduleNumber: number) => {
    setUploadInitSubjectId(subject.id);
    setUploadInitModule(moduleNumber);
    setIsUploadModalOpen(true);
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
              moderatorNotes: 'Reviewed syllabus alignment and academic integrity.',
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

  const quickJumpMatches = subjects.filter((s) => {
    const q = quickJumpQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      s.code.toLowerCase().includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.department.toLowerCase().includes(q)
    );
  });

  const currentQuickJumpIndex = quickJumpMatches.length
    ? Math.min(activeQuickJumpIndex, quickJumpMatches.length - 1)
    : -1;

  useEffect(() => {
    if (!isQuickJumpOpen || currentQuickJumpIndex < 0) return;
    quickJumpOptionRefs.current[currentQuickJumpIndex]?.scrollIntoView({
      block: 'nearest',
    });
  }, [currentQuickJumpIndex, isQuickJumpOpen]);

  const handleQuickJumpKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (!quickJumpMatches.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveQuickJumpIndex(
        (currentQuickJumpIndex + 1) % quickJumpMatches.length,
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveQuickJumpIndex(
        (currentQuickJumpIndex - 1 + quickJumpMatches.length) %
          quickJumpMatches.length,
      );
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveQuickJumpIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveQuickJumpIndex(quickJumpMatches.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const activeSubject = quickJumpMatches[currentQuickJumpIndex];
      if (!activeSubject) return;
      setActiveTab('browse');
      handleSelectSubject(activeSubject);
      closeQuickJump();
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-main)] selection:bg-[var(--accent-primary)] selection:text-[var(--accent-primary-text)] transition-colors">
      <Navbar
        currentRole={currentRole}
        currentUserName={currentUserName}
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          if (tab === 'browse') {
            setSelectedSubject(null);
            router.push('/');
          }
        }}
        onOpenUpload={handleOpenUpload}
        pendingReviewCount={pendingReviewCount}
        myUploadsCount={myUploadsCount}
        onOpenQuickJump={() => setIsQuickJumpOpen(true)}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        isSubpage={Boolean(initialSubject)}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-7">
        {(accountLoadError ||
          primaryResourceError ||
          secondaryResourceError ||
          moderationError) && (
          <div
            className="mb-5 rounded-xl border-2 border-[#F97316] bg-[#F97316]/10 p-3 text-sm font-semibold text-[#F97316]"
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

        {activeTab === 'browse' && (
          <>
            {selectedSubject ? (
              <SubjectView
                subject={selectedSubject}
                resources={resources}
                onBack={() => {
                  setSelectedSubject(null);
                  router.push('/');
                }}
                onPreviewResource={(res: Resource) => setPreviewResource(res)}
                onReportResource={(res: Resource) => setReportTargetResource(res)}
                onOpenUploadForSubject={handleOpenUploadForSubject}
              />
            ) : (
              <SemesterSelector
                subjects={subjects}
                resources={resources}
                onSelectSubject={handleSelectSubject}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                bookmarkedIds={pinnedIds}
                onToggleBookmark={handleToggleBookmark}
                recentSubjects={recentSubjects}
                onClearRecent={handleClearRecent}
                onOpenCommandPalette={() => setIsQuickJumpOpen(true)}
              />
            )}
          </>
        )}

        {activeTab === 'my-uploads' && currentRole && (
          <ContributorDashboard
            resources={resources}
            onOpenUpload={handleOpenUpload}
            onPreviewResource={(res: Resource) => setPreviewResource(res)}
            onSubmitForReview={handleSubmitForReview}
            onDeleteDraft={handleDeleteDraft}
            invitations={reviewInvitations}
            onRespondToInvitation={handleReviewInvitation}
            onRequestReviewer={handleRequestReviewer}
            onReplaceFile={handleReplaceFile}
          />
        )}

        {activeTab === 'moderator' &&
          (currentRole === 'moderator' || currentRole === 'admin') && (
          <ModeratorQueue
            resources={resources}
            moderationLogs={moderationLogs}
            reports={reports}
            onApprove={handleApprove}
            onReject={handleReject}
            onRequestChanges={handleRequestChanges}
            onPreviewResource={(res: Resource) => setPreviewResource(res)}
            onResolveReport={handleResolveReport}
            onFlagReport={handleFlagReport}
            onClaimReview={handleClaimReview}
            onAssignReviewer={handleAssignReviewer}
            onApproveReviewerRequest={handleApproveReviewerRequest}
          />
        )}

        {activeTab === 'admin' && currentRole === 'admin' && (
          <AdminCatalog
            subjects={subjects}
            onAddSubject={handleAddSubject}
            onDeleteSubject={handleDeleteSubject}
          />
        )}
      </main>

      <UploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        subjects={subjects}
        initialSubjectId={uploadInitSubjectId}
        initialModuleNumber={uploadInitModule}
        onUploadSuccess={handleUploadSuccess}
      />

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

      <ReportModal
        resource={reportTargetResource}
        onClose={() => setReportTargetResource(null)}
        onSubmitReport={handleSubmitReport}
      />

      <footer className="mt-14 border-t-2 border-[var(--border-main)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--text-sub)]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono font-extrabold text-[var(--text-main)]">
              VIT-Prep 2.0
            </span>
            <span>•</span>
            <span>Course resources shared by contributors</span>
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] font-bold">
            <span className="flex items-center gap-1.5 text-[#22C55E]">
              <span className="h-2 w-2 rounded-full bg-[#22C55E]" />

            </span>
            <span>PRESS CTRL+K TO JUMP</span>
          </div>
        </div>
      </footer>

      <AnimatePresence>
        {isQuickJumpOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeQuickJump}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -8 }}
              transition={{ type: 'spring', stiffness: 460, damping: 30 }}
              className="mic-window relative z-10 w-full max-w-xl rounded-2xl overflow-hidden"
            >
              <div className="flex items-center gap-3 border-b-2 border-[var(--border-main)] bg-[var(--bg-elevated)] px-4 py-3.5">
                <span className="font-mono text-xs font-extrabold text-[var(--accent-primary)]">
                  JUMP &gt;
                </span>
                <input
                  ref={quickJumpInputRef}
                  type="text"
                  role="combobox"
                  aria-expanded={isQuickJumpOpen}
                  aria-controls="quick-jump-results"
                  aria-activedescendant={
                    currentQuickJumpIndex >= 0
                      ? `quick-jump-option-${currentQuickJumpIndex}`
                      : undefined
                  }
                  aria-autocomplete="list"
                  value={quickJumpQuery}
                  onChange={(e) => {
                    setQuickJumpQuery(e.target.value);
                    setActiveQuickJumpIndex(0);
                  }}
                  onKeyDown={handleQuickJumpKeyDown}
                  placeholder="Type course code (BCSE202L, BMAT201L) or title..."
                  className="flex-1 bg-transparent font-mono text-sm font-semibold text-[var(--text-main)] placeholder:text-[var(--text-sub)] focus:outline-hidden"
                />
                <button
                  type="button"
                  onClick={closeQuickJump}
                  className="rounded border border-[var(--border-main)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--text-sub)] hover:text-[var(--text-main)] cursor-pointer"
                >
                  ESC
                </button>
              </div>

              <div
                id="quick-jump-results"
                role="listbox"
                className="max-h-80 overflow-y-auto divide-y divide-[var(--border-main)]/30"
              >
                {quickJumpMatches.length === 0 ? (
                  <div className="p-8 text-center font-mono text-xs text-[var(--text-sub)]">
                    No matching course found for &ldquo;{quickJumpQuery}&rdquo;
                  </div>
                ) : (
                  quickJumpMatches.map((subj, index) => (
                    <div
                      key={subj.id}
                      ref={(element) => {
                        quickJumpOptionRefs.current[index] = element;
                      }}
                      id={`quick-jump-option-${index}`}
                      role="option"
                      aria-selected={currentQuickJumpIndex === index}
                      onMouseMove={() => setActiveQuickJumpIndex(index)}
                      onClick={() => {
                        setActiveTab('browse');
                        handleSelectSubject(subj);
                        closeQuickJump();
                      }}
                      className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                        currentQuickJumpIndex === index
                          ? 'bg-[var(--accent-primary)]/15 ring-2 ring-inset ring-[var(--accent-primary)]'
                          : 'hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[var(--accent-primary)] px-2 py-0.5 font-mono text-xs font-extrabold text-[var(--accent-primary-text)]">
                            {subj.code}
                          </span>
                          <span className="font-mono text-[11px] font-bold text-[var(--text-sub)]">
                            SEM {subj.semester}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-bold text-[var(--text-main)]">
                          {subj.name}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-extrabold text-[var(--accent-primary)]">
                        OPEN →
                      </span>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}