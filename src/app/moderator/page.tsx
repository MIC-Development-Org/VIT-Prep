'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import type { ModerationLog, Resource, UserReport, UserRole } from '@/types';
import { useTheme } from '@/lib/use-theme';
import { Navbar } from '@/components/Navbar';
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
  const router = useRouter();
  const [theme, toggleTheme] = useTheme();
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

  const pendingReviewCount = resources.filter((r) => r.status === 'PND').length;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-main)] selection:bg-[var(--accent-primary)] selection:text-[var(--accent-primary-text)] transition-colors">
      <Navbar
        currentRole={role}
        currentUserName={userName}
        activeTab="moderator"
        onTabChange={() => router.push('/')}
        pendingReviewCount={pendingReviewCount}
        theme={theme}
        onToggleTheme={toggleTheme}
        isSubpage
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {loading ? (
          <div className="mic-window rounded-2xl p-8 text-center font-mono text-sm text-[var(--text-sub)]">
            Loading moderator queue...
          </div>
        ) : role !== 'moderator' && role !== 'admin' ? (
          <div className="mic-window mx-auto max-w-md rounded-2xl p-8 text-center">
            <h2 className="text-lg font-bold text-[var(--text-main)]">
              Moderator Access Required
            </h2>
            <p className="mt-2 text-sm text-[var(--text-sub)]">
              You need a moderator or admin account to access this page.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              {!role && (
                <button
                  type="button"
                  onClick={() => void signIn('google')}
                  className="mic-btn-tactile rounded-lg bg-[var(--accent-primary)] px-4 py-2 font-mono text-xs font-extrabold text-[var(--accent-primary-text)] cursor-pointer"
                >
                  Sign in with Google
                </button>
              )}
              <Link
                href="/"
                className="mic-btn-tactile rounded-lg bg-[var(--bg-elevated)] px-4 py-2 font-mono text-xs font-extrabold text-[var(--text-main)]"
              >
                Back to Home
              </Link>
            </div>
          </div>
        ) : (
          <>
            {errorMessage && (
              <div className="mb-4 rounded-xl border-2 border-[#F97316] bg-[#F97316]/10 px-4 py-3 text-sm font-semibold text-[#F97316]">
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
