'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';
import type { ModerationLog, Resource, UserReport, UserRole } from '@/types';
import { ModeratorQueue } from '@/components/ModeratorQueue';
import { ResourcePreviewModal } from '@/components/ResourcePreviewModal';

interface MeResponse {
  authenticated?: boolean;
  id?: string;
  name?: string;
  role?: UserRole | null;
}

interface ModeratorQueueResponse {
  moderationLogs?: ModerationLog[];
  reports?: UserReport[];
}

export default function ModeratorPage() {
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<UserRole | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [resources, setResources] = useState<Resource[]>([]);
  const [moderationLogs, setModerationLogs] = useState<ModerationLog[]>([]);
  const [reports, setReports] = useState<UserReport[]>([]);
  const [previewResource, setPreviewResource] = useState<Resource | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadQueueData = useCallback(async () => {
    try {
      const meRes = await fetch('/api/me', { cache: 'no-store' });
      const me: MeResponse = meRes.ok ? await meRes.json() : {};
      const resolvedRole = me.role ?? null;
      setRole(resolvedRole);
      setUserName(me.name ?? null);
      setErrorMessage(null);

      if (resolvedRole !== 'moderator' && resolvedRole !== 'admin') {
        return;
      }

      const [queueRes, resourcesRes] = await Promise.all([
        fetch('/api/moderator/queue', { cache: 'no-store' }),
        fetch('/api/resources', { cache: 'no-store' }),
      ]);

      if (!queueRes.ok) {
        const err = await queueRes.json().catch(() => ({}));
        setErrorMessage(err.error || 'Unable to load moderator queue.');
        return;
      }

      const queueData: ModeratorQueueResponse = await queueRes.json();
      setModerationLogs(queueData.moderationLogs ?? []);
      setReports(queueData.reports ?? []);

      if (resourcesRes.ok) {
        const resourceList: Resource[] = await resourcesRes.json();
        setResources(resourceList);
      }
    } catch {
      setErrorMessage('Failed to load moderator workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadQueueData());
  }, [loadQueueData]);

  const handleReviewAction = async (
    resourceId: string,
    action: 'approve' | 'reject' | 'request-changes',
    notes?: string,
  ) => {
    const res = await fetch(`/api/resources/${resourceId}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, comment: notes }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setErrorMessage(err.error || 'Review action failed.');
      return;
    }
    await loadQueueData();
  };

  const handleReportAction = async (
    reportId: string,
    action: 'resolve' | 'flag',
  ) => {
    const res = await fetch(`/api/reports/${reportId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setErrorMessage(err.error || 'Report action failed.');
      return;
    }
    await loadQueueData();
  };

  const handleClaimReview = async (resourceId: string) => {
    const res = await fetch(`/api/resources/${resourceId}/reviewers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'claim' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setErrorMessage(err.error || 'Could not claim review.');
      return;
    }
    await loadQueueData();
  };

  const handleAssignReviewer = async (
    resourceId: string,
    email: string,
    reassign: boolean,
  ) => {
    const res = await fetch(`/api/resources/${resourceId}/reviewers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: reassign ? 'reassign' : 'assign',
        email,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setErrorMessage(err.error || 'Could not assign reviewer.');
      return;
    }
    await loadQueueData();
  };

  const handleApproveReviewerRequest = async (
    resourceId: string,
    assignmentId: string,
  ) => {
    const res = await fetch(`/api/resources/${resourceId}/reviewers`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assignmentId, action: 'approve-request' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setErrorMessage(err.error || 'Could not approve reviewer request.');
      return;
    }
    await loadQueueData();
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Moderator Workspace
            </h1>
            <p className="text-xs text-slate-500">
              {userName ? `Signed in as ${userName} (${role})` : 'Moderation'}
            </p>
          </div>
          <nav className="flex items-center gap-2">
            <Link
              href="/"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Course Catalog
            </Link>
            {role === 'admin' && (
              <Link
                href="/admin"
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Admin Panel
              </Link>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading moderator queue...
          </div>
        ) : role !== 'moderator' && role !== 'admin' ? (
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
            <h2 className="text-lg font-bold text-slate-900">
              Moderator Access Required
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              You need a moderator or admin account to access this page.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              {!role && (
                <button
                  type="button"
                  onClick={() => void signIn('google')}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Sign in with Google
                </button>
              )}
              <Link
                href="/"
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Back to Home
              </Link>
            </div>
          </div>
        ) : (
          <>
            {errorMessage && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {errorMessage}
              </div>
            )}
            <ModeratorQueue
              resources={resources}
              moderationLogs={moderationLogs}
              reports={reports}
              onApprove={(id, notes) =>
                void handleReviewAction(id, 'approve', notes)
              }
              onReject={(id, reason) =>
                void handleReviewAction(id, 'reject', reason)
              }
              onRequestChanges={(id, notes) =>
                void handleReviewAction(id, 'request-changes', notes)
              }
              onPreviewResource={(res) => setPreviewResource(res)}
              onResolveReport={(id) => void handleReportAction(id, 'resolve')}
              onFlagReport={(id) => void handleReportAction(id, 'flag')}
              onClaimReview={(id) => void handleClaimReview(id)}
              onAssignReviewer={(id, email, reassign) =>
                void handleAssignReviewer(id, email, reassign)
              }
              onApproveReviewerRequest={(resId, assignId) =>
                void handleApproveReviewerRequest(resId, assignId)
              }
            />
          </>
        )}
      </main>

      {previewResource && (
        <ResourcePreviewModal
          resource={previewResource}
          onClose={() => setPreviewResource(null)}
          onDownload={(res) => {
            window.open(res.fileUrl, '_blank', 'noopener,noreferrer');
          }}
        />
      )}
    </div>
  );
}
