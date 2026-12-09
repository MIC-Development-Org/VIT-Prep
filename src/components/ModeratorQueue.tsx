'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Resource, ModerationLog, UserReport } from '@/types';
import {
  ShieldCheckIcon,
  CheckBadgeIcon,
  EyeIcon,
  CloseIcon,
} from './icons';

interface ModeratorQueueProps {
  resources: Resource[];
  moderationLogs: ModerationLog[];
  reports: UserReport[];
  onApprove: (resourceId: string, moderatorNotes?: string) => void;
  onReject: (resourceId: string, reason: string) => void;
  onRequestChanges: (resourceId: string, notes: string) => void;
  onPreviewResource: (resource: Resource) => void;
  onResolveReport: (reportId: string) => void;
  onFlagReport: (reportId: string) => void;
  onClaimReview: (resourceId: string) => void;
  onAssignReviewer: (
    resourceId: string,
    email: string,
    reassign: boolean,
  ) => void;
  onApproveReviewerRequest: (
    resourceId: string,
    assignmentId: string,
  ) => void;
}

export function ModeratorQueue({
  resources,
  moderationLogs,
  reports,
  onApprove,
  onReject,
  onRequestChanges,
  onPreviewResource,
  onResolveReport,
  onFlagReport,
  onClaimReview,
  onAssignReviewer,
  onApproveReviewerRequest,
}: ModeratorQueueProps) {
  const [activeTab, setActiveTab] = useState<'pending' | 'logs' | 'reports'>('pending');
  const [rejectingResourceId, setRejectingResourceId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState<string>('');
  const [requestingResourceId, setRequestingResourceId] = useState<string | null>(null);
  const [changeNotes, setChangeNotes] = useState<string>('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [reviewerEmails, setReviewerEmails] = useState<Record<string, string>>({});

  const pendingResources = resources.filter((r) => r.status === 'PND');
  const uniqueSubjects = Array.from(
    new Set(pendingResources.map((r) => r.subjectCode))
  );

  const filteredPending =
    subjectFilter === 'all'
      ? pendingResources
      : pendingResources.filter((r) => r.subjectCode === subjectFilter);

  const handleConfirmReject = () => {
    if (!rejectingResourceId || !rejectionReason.trim()) return;
    onReject(rejectingResourceId, rejectionReason);
    setRejectingResourceId(null);
    setRejectionReason('');
  };

  const handleConfirmRequestChanges = () => {
    if (!requestingResourceId || !changeNotes.trim()) return;
    onRequestChanges(requestingResourceId, changeNotes);
    setRequestingResourceId(null);
    setChangeNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Header Window */}
      <div className="mic-window rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-md border border-[#F97316]/50 bg-[#F97316]/15 px-3 py-1 font-mono text-xs font-extrabold text-[#F97316]">
              <ShieldCheckIcon className="w-4 h-4" />
              MIC MODERATOR WORKFLOW
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-main)]">
              Moderation Review Queue
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-sub)]">
              Review student uploads, verify syllabus alignment, issue Verified badges, and track audit history.
            </p>
          </div>

          <div className="flex items-center gap-4 bg-[var(--bg-elevated)] px-5 py-3.5 rounded-xl border-2 border-[var(--border-main)]">
            <div>
              <div className="font-mono text-2xl font-extrabold text-[#FACC15]">
                {pendingResources.length}
              </div>
              <div className="font-mono text-[11px] text-[var(--text-sub)] font-bold">
                Pending Review
              </div>
            </div>
            <div className="h-8 w-px bg-[var(--border-main)]" />
            <div>
              <div className="font-mono text-2xl font-extrabold text-[#F97316]">
                {reports.filter((r) => !r.resolved).length}
              </div>
              <div className="font-mono text-[11px] text-[var(--text-sub)] font-bold">
                Flagged Reports
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-surface)] p-1.5">
        {[
          { id: 'pending', label: `Pending (${pendingResources.length})` },
          { id: 'reports', label: `Reports (${reports.filter((r) => !r.resolved).length})` },
          { id: 'logs', label: `Audit Log (${moderationLogs.length})` },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as 'pending' | 'logs' | 'reports')}
              className={`rounded-lg px-4 py-1.5 font-mono text-xs font-extrabold transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'text-[var(--text-sub)] hover:text-[var(--text-main)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PENDING SUBMISSIONS */}
      {activeTab === 'pending' && (
        <div className="space-y-4">
          {uniqueSubjects.length > 0 && (
            <div className="flex items-center gap-2.5 bg-[var(--bg-surface)] px-4 py-3 rounded-xl border-2 border-[var(--border-main)]">
              <span className="font-mono text-xs font-bold text-[var(--text-sub)]">
                FILTER COURSE:
              </span>
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="rounded-lg border border-[var(--border-main)] bg-[var(--bg-elevated)] px-3 py-1 font-mono text-xs text-[var(--text-main)] font-extrabold outline-none cursor-pointer"
              >
                <option value="all">All Pending Courses</option>
                {uniqueSubjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          )}

          {filteredPending.length === 0 ? (
            <div className="mic-window rounded-2xl p-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#22C55E]/20 border border-[#22C55E] text-[#22C55E]">
                <CheckBadgeIcon className="w-6 h-6" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-[var(--text-main)]">
                Review Queue is Clear
              </h3>
              <p className="mt-1 text-xs text-[var(--text-sub)] max-w-sm mx-auto">
                No pending submissions waiting for review.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPending.map((res) => (
                <div
                  key={res.id}
                  className="mic-window rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-5"
                >
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-[var(--accent-primary)] bg-[var(--bg-elevated)] px-2.5 py-0.5 rounded border border-[var(--border-main)]">
                        {res.subjectCode}
                      </span>
                      <span className="rounded bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--text-sub)]">
                        Module {res.moduleNumber}
                      </span>
                      <span className="rounded bg-[#3B82F6]/15 border border-[#3B82F6]/40 text-[#3B82F6] px-2.5 py-0.5 font-mono text-xs font-extrabold">
                        {res.resourceType}
                      </span>
                      {res.academicYear && (
                        <span className="rounded bg-[#F97316]/15 border border-[#F97316]/40 text-[#F97316] px-2.5 py-0.5 font-mono text-xs font-extrabold">
                          {res.academicYear}
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-[var(--text-main)]">{res.title}</h3>
                    <p className="text-xs text-[var(--text-sub)] line-clamp-2">{res.description}</p>

                    <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[var(--text-sub)] pt-1">
                      <span>
                        Uploader: <strong className="text-[var(--text-main)]">{res.uploaderName}</strong> ({res.uploaderRegNo})
                      </span>
                      <span>•</span>
                      <span>
                        {res.fileSize} ({res.fileFormat.toUpperCase()})
                      </span>
                    </div>
                  </div>

                  {/* Reviewer and moderator actions */}
                  <div className="flex flex-wrap items-center gap-2 border-t md:border-t-0 md:border-l border-[var(--border-main)]/40 pt-3 md:pt-0 md:pl-5">
                    {res.canClaimReview && (
                      <button
                        type="button"
                        onClick={() => onClaimReview(res.id)}
                        className="mic-btn-tactile rounded-lg bg-[#8B5CF6] px-3 py-2 font-mono text-xs font-extrabold text-white cursor-pointer"
                      >
                        Claim review
                      </button>
                    )}
                    {res.activeReviewerName && !res.canReview && (
                      <span className="font-mono text-xs text-[var(--text-sub)]">
                        Assigned to {res.activeReviewerName}
                      </span>
                    )}
                    {res.canManageReviewers && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="email"
                          value={reviewerEmails[res.id] ?? ''}
                          onChange={(event) =>
                            setReviewerEmails((previous) => ({
                              ...previous,
                              [res.id]: event.target.value,
                            }))
                          }
                          placeholder="Reviewer institutional email"
                          className="w-48 rounded-lg border border-[var(--border-main)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-main)]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onAssignReviewer(
                              res.id,
                              reviewerEmails[res.id]?.trim() ?? '',
                              Boolean(res.activeReviewerName),
                            )
                          }
                          disabled={!reviewerEmails[res.id]?.trim()}
                          className="mic-btn-tactile rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 font-mono text-xs font-extrabold text-[var(--text-main)] disabled:opacity-50 cursor-pointer"
                        >
                          {res.activeReviewerName ? 'Reassign' : 'Assign'}
                        </button>
                      </div>
                    )}
                    {res.pendingReviewerRequestId && (
                      <button
                        type="button"
                        onClick={() =>
                          onApproveReviewerRequest(
                            res.id,
                            res.pendingReviewerRequestId!,
                          )
                        }
                        className="mic-btn-tactile rounded-lg bg-[#FACC15] px-2.5 py-1.5 font-mono text-xs font-extrabold text-[#09090B] cursor-pointer"
                      >
                        Invite requested {res.pendingReviewerRequestName}
                      </button>
                    )}
                    {res.canReview && (
                      <>
                        <button
                          type="button"
                          onClick={() => onPreviewResource(res)}
                          disabled={!res.canPreview}
                          className="mic-btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs font-extrabold text-[var(--text-main)] disabled:opacity-50 cursor-pointer"
                        >
                          <EyeIcon className="w-4 h-4" />
                          Inspect
                        </button>

                        <button
                          type="button"
                          onClick={() => onApprove(res.id)}
                          className="mic-btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-[#22C55E] px-3.5 py-2 font-mono text-xs font-extrabold text-[#09090B] cursor-pointer"
                        >
                          <CheckBadgeIcon className="w-4 h-4" />
                          Approve
                        </button>

                        <button
                          type="button"
                          onClick={() => setRequestingResourceId(res.id)}
                          className="mic-btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-[#FACC15] px-3 py-2 font-mono text-xs font-extrabold text-[#09090B] cursor-pointer"
                        >
                          Edits
                        </button>

                        <button
                          type="button"
                          onClick={() => setRejectingResourceId(res.id)}
                          className="mic-btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-[#F97316] px-3 py-2 font-mono text-xs font-extrabold text-[#09090B] cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ABUSE REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-3">
          {reports.length === 0 ? (
            <div className="mic-window rounded-2xl p-12 text-center text-[var(--text-sub)] text-xs">
              No reported resources in the queue.
            </div>
          ) : (
            reports.map((rep) => (
              <div
                key={rep.id}
                className="mic-window rounded-2xl p-5 flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#F97316]/15 border border-[#F97316]/40 text-[#F97316] px-2.5 py-0.5 font-mono text-[11px] font-extrabold uppercase">
                      {rep.reason}
                    </span>
                    <span className="font-mono text-xs text-[var(--text-sub)]">
                      Reported by {rep.reportedBy} • {new Date(rep.timestamp).toLocaleDateString()}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-[var(--text-main)]">{rep.resourceTitle}</h4>
                  <p className="text-xs text-[var(--text-sub)]">&ldquo;{rep.notes}&rdquo;</p>
                </div>

                <div>
                  {rep.resolved ? (
                    <span className="font-mono text-xs font-extrabold text-[#22C55E] bg-[#22C55E]/15 border border-[#22C55E]/40 px-3 py-1 rounded">
                      Resolved
                    </span>
                  ) : (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => onFlagReport(rep.id)}
                        className="mic-btn-tactile rounded-lg bg-[#F97316] text-[#09090B] px-3.5 py-1.5 font-mono text-xs font-extrabold cursor-pointer"
                      >
                        Flag &amp; hide
                      </button>
                      <button
                        type="button"
                        onClick={() => onResolveReport(rep.id)}
                        className="mic-btn-tactile rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-text)] px-4 py-1.5 font-mono text-xs font-extrabold cursor-pointer"
                      >
                        Mark Resolved
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: MODERATION AUDIT LOGS */}
      {activeTab === 'logs' && (
        <div className="mic-window rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[var(--text-sub)]">
              <thead className="bg-[var(--bg-elevated)] border-b-2 border-[var(--border-main)] text-[var(--text-main)] font-mono font-extrabold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Resource Title</th>
                  <th className="px-4 py-3">Moderator</th>
                  <th className="px-4 py-3">Reason / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-main)]/30">
                {moderationLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--bg-elevated)]">
                    <td className="px-4 py-3 font-mono text-[11px]">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                          log.action === 'APPROVED'
                            ? 'bg-[#22C55E]/20 text-[#22C55E]'
                            : log.action === 'REJECTED'
                            ? 'bg-[#F97316]/20 text-[#F97316]'
                            : 'bg-[#FACC15]/20 text-[#FACC15]'
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)] max-w-xs truncate">
                      {log.resourceTitle}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[var(--text-main)]">{log.moderatorName}</td>
                    <td className="px-4 py-3 text-[11px]">{log.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* REJECTION REASON MODAL */}
      <AnimatePresence>
        {rejectingResourceId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setRejectingResourceId(null)}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="mic-window relative z-10 w-full max-w-md rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[var(--text-main)]">
                  Provide Rejection Reason
                </h3>
                <button
                  type="button"
                  onClick={() => setRejectingResourceId(null)}
                  className="text-[var(--text-sub)] hover:text-[var(--text-main)] cursor-pointer"
                >
                  <CloseIcon className="w-5 h-5" />
                </button>
              </div>
              <textarea
                rows={3}
                required
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. Outdated syllabus topics, blurry scan, or duplicate..."
                className="w-full rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-elevated)] p-2.5 text-xs text-[var(--text-main)] focus:outline-hidden"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectingResourceId(null)}
                  className="px-4 py-1.5 font-mono text-xs font-bold text-[var(--text-sub)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!rejectionReason.trim()}
                  onClick={handleConfirmReject}
                  className="mic-btn-tactile px-4 py-2 font-mono text-xs font-extrabold text-[#09090B] bg-[#F97316] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  Confirm Rejection
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* REQUEST CHANGES MODAL */}
      <AnimatePresence>
        {requestingResourceId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setRequestingResourceId(null)}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="mic-window relative z-10 w-full max-w-md rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[var(--text-main)]">
                  Request Revisions
                </h3>
                <button
                  type="button"
                  onClick={() => setRequestingResourceId(null)}
                  className="text-[var(--text-sub)] hover:text-[var(--text-main)] cursor-pointer"
                >
                  <CloseIcon className="w-5 h-5" />
                </button>
              </div>
              <textarea
                rows={3}
                value={changeNotes}
                onChange={(e) => setChangeNotes(e.target.value)}
                placeholder="e.g. Please specify whether this paper is CAT-1 or CAT-2..."
                className="w-full rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-elevated)] p-2.5 text-xs text-[var(--text-main)] focus:outline-hidden"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRequestingResourceId(null)}
                  className="px-4 py-1.5 font-mono text-xs font-bold text-[var(--text-sub)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!changeNotes.trim()}
                  onClick={handleConfirmRequestChanges}
                  className="mic-btn-tactile px-4 py-2 font-mono text-xs font-extrabold text-[#09090B] bg-[#FACC15] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  Send Request
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}