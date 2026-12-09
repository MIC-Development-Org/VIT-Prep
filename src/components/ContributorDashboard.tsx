'use client';

import React, { useState } from 'react';
import { Resource, ResourceReviewEvent, ReviewInvitation } from '@/types';
import {
  CheckBadgeIcon,
  UploadCloudIcon,
  FileTextIcon,
  EyeIcon,
} from './icons';

const RESOURCE_STATUSES = [
  'DFT',
  'PND',
  'APR',
  'REJ',
  'CHG',
  'WDR',
  'ARC',
  'DEL',
] as const;

function isReviewEvent(value: unknown): value is ResourceReviewEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as Record<string, unknown>;
  return (
    typeof event.id === 'string' &&
    typeof event.eventType === 'string' &&
    (event.actorName === null || typeof event.actorName === 'string') &&
    (event.targetUserName === null ||
      typeof event.targetUserName === 'string') &&
    (event.fromStatus === null ||
      RESOURCE_STATUSES.some((status) => status === event.fromStatus)) &&
    (event.toStatus === null ||
      RESOURCE_STATUSES.some((status) => status === event.toStatus)) &&
    typeof event.resourceVersion === 'number' &&
    (event.comment === null || typeof event.comment === 'string') &&
    typeof event.createdAt === 'string'
  );
}

interface ContributorDashboardProps {
  resources: Resource[];
  onOpenUpload: () => void;
  onPreviewResource: (resource: Resource) => void;
  onSubmitForReview: (resourceId: string) => void;
  invitations: ReviewInvitation[];
  onRespondToInvitation: (
    invitation: ReviewInvitation,
    action: 'accept' | 'decline',
  ) => void;
  onRequestReviewer: (resourceId: string, email: string) => void;
  onReplaceFile: (resourceId: string, file: File) => void;
}

export function ContributorDashboard({
  resources,
  onOpenUpload,
  onPreviewResource,
  onSubmitForReview,
  invitations,
  onRespondToInvitation,
  onRequestReviewer,
  onReplaceFile,
}: ContributorDashboardProps) {
  const [reviewerEmails, setReviewerEmails] = useState<Record<string, string>>({});
  const [historyResourceId, setHistoryResourceId] = useState<string | null>(null);
  const [reviewHistory, setReviewHistory] = useState<
    Record<string, ResourceReviewEvent[]>
  >({});
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [loadingHistoryId, setLoadingHistoryId] = useState<string | null>(null);
  const myResources = resources.filter((resource) => resource.isMine);

  const approvedCount = myResources.filter(
    (resource) => resource.status === 'APR' || resource.status === 'ARC',
  ).length;
  const pendingCount = myResources.filter((resource) => resource.status === 'PND').length;
  const changesCount = myResources.filter((resource) => resource.status === 'CHG').length;
  const rejectedCount = myResources.filter((resource) => resource.status === 'REJ').length;

  const toggleReviewHistory = async (resourceId: string) => {
    if (historyResourceId === resourceId) {
      setHistoryResourceId(null);
      setHistoryError(null);
      return;
    }
    setHistoryResourceId(resourceId);
    setHistoryError(null);
    if (reviewHistory[resourceId]) return;

    setLoadingHistoryId(resourceId);
    try {
      const resource = resources.find((item) => item.id === resourceId);
      const response = await fetch(
        resource?.source === 'mongodb-dropbox'
          ? `/api/mongodb-dropbox/resources/${resourceId}/reviews`
          : `/api/resources/${resourceId}/reviews`,
        {
        cache: 'no-store',
        },
      );
      const result: unknown = await response.json();
      if (
        !response.ok ||
        !Array.isArray(result) ||
        !result.every(isReviewEvent)
      ) {
        throw new Error('Unable to load review history.');
      }
      setReviewHistory((previous) => ({
        ...previous,
        [resourceId]: result,
      }));
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : 'Unable to load review history.',
      );
    } finally {
      setLoadingHistoryId(null);
    }
  };

  return (
    <div className="space-y-6">
      {invitations.length > 0 && (
        <section className="rounded-2xl border border-purple-200 bg-purple-50 p-4">
          <h2 className="text-sm font-bold text-purple-900">Review invitations</h2>
          <div className="mt-3 space-y-2">
            {invitations.map((invitation) => (
              <div
                key={invitation.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {invitation.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    {invitation.subjectCode} · Module {invitation.moduleNumber}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => onRespondToInvitation(invitation, 'accept')}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Accept
                  </button>
                  <button
                    onClick={() => onRespondToInvitation(invitation, 'decline')}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {/* Header Banner */}
      <div className="rounded-3xl border border-emerald-200 bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-900 p-6 sm:p-8 text-white shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
              <CheckBadgeIcon className="w-4 h-4 text-emerald-300" />
              Contributor Dashboard (PRD FR-10)
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              My Submissions & Status
            </h1>
            <p className="text-xs sm:text-sm text-emerald-200">
              Track real-time review status, read moderator feedback, and monitor your verified contributions.
            </p>
          </div>

          <button
            onClick={onOpenUpload}
            className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-md hover:bg-emerald-400 transition-all active:scale-95 self-start sm:self-auto"
          >
            <UploadCloudIcon className="w-4 h-4" />
            Upload New Resource
          </button>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-2xl font-black text-slate-900">{myResources.length}</div>
          <div className="text-xs font-semibold text-slate-500">Total Uploads</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
          <div className="text-2xl font-black text-emerald-700">{approvedCount}</div>
          <div className="text-xs font-semibold text-emerald-800">Approved & Verified</div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
          <div className="text-2xl font-black text-amber-700">{pendingCount}</div>
          <div className="text-xs font-semibold text-amber-800">In Review Queue</div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 shadow-xs">
          <div className="text-2xl font-black text-rose-700">{rejectedCount + changesCount}</div>
          <div className="text-xs font-semibold text-rose-800">Feedback / Action Required</div>
        </div>
      </div>

      {/* Submissions List */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">Submitted Resources</h2>

        {myResources.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <FileTextIcon className="w-6 h-6" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-slate-900">No uploads yet</h3>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
              Share your high quality handwritten notes, slides, or previous year papers with the VIT community.
            </p>
            <button
              onClick={onOpenUpload}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700"
            >
              Start Contributing
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {myResources.map((res) => {
              const getStatusBadge = () => {
                switch (res.status) {
                  case 'APR':
                  case 'ARC':
                    return (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-xs font-bold">
                        <CheckBadgeIcon className="w-3.5 h-3.5 text-emerald-600" />
                        Approved &amp; Live
                      </span>
                    );
                  case 'DFT':
                    return (
                      <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-700 px-2.5 py-0.5 text-xs font-bold">
                        Draft
                      </span>
                    );
                  case 'PND':
                    return (
                      <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-xs font-bold">
                        Under Moderator Review
                      </span>
                    );
                  case 'CHG':
                    return (
                      <span className="inline-flex items-center rounded-full bg-blue-100 text-blue-800 px-2.5 py-0.5 text-xs font-bold">
                        Changes Requested
                      </span>
                    );
                  case 'REJ':
                    return (
                      <span className="inline-flex items-center rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 text-xs font-bold">
                        Rejected
                      </span>
                    );
                  case 'WDR':
                    return (
                      <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-700 px-2.5 py-0.5 text-xs font-bold">
                        Withdrawn
                      </span>
                    );
                }
              };

              return (
                <div key={res.id} className="space-y-2">
                  <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                        {res.subjectCode}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                        Module {res.moduleNumber}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                        {res.resourceType}
                      </span>
                      {getStatusBadge()}
                    </div>

                    <h3 className="text-base font-bold text-slate-900">{res.title}</h3>
                    <p className="text-xs text-slate-500 line-clamp-1">{res.description}</p>

                    {/* Moderator Feedback Notice */}
                    {res.moderatorNotes && (
                      <div className="mt-2 rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-xs">
                        <strong className="text-slate-800">Moderator Feedback: </strong>
                        <span className="text-slate-600">{res.moderatorNotes}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 border-t md:border-t-0 md:border-l border-slate-100 pt-3 md:pt-0 md:pl-4">
                    <button
                      onClick={() => onPreviewResource(res)}
                      disabled={!res.canPreview}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 transition-colors"
                    >
                      <EyeIcon className="w-4 h-4 text-slate-500" />
                      View Upload
                    </button>
                    <button
                      onClick={() => void toggleReviewHistory(res.id)}
                      aria-expanded={historyResourceId === res.id}
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {historyResourceId === res.id
                        ? 'Hide history'
                        : 'Review history'}
                    </button>
                    {res.status === 'DFT' || res.status === 'CHG' ? (
                      <button
                        onClick={() => onSubmitForReview(res.id)}
                        className="rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        {res.status === 'DFT' ? 'Submit for review' : 'Resubmit'}
                      </button>
                    ) : null}
                    {(res.status === 'DFT' || res.status === 'CHG') && (
                      <label className="cursor-pointer rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">
                        Replace file
                        <input
                          type="file"
                          className="sr-only"
                          accept=".pdf,.ppt,.pptx,.doc,.docx,.png,.jpg,.jpeg,.webp"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) onReplaceFile(res.id, file);
                            event.target.value = '';
                          }}
                        />
                      </label>
                    )}
                    {res.canRequestReviewer && (
                      <div className="flex items-center gap-1">
                        <input
                          type="email"
                          value={reviewerEmails[res.id] ?? ''}
                          onChange={(event) =>
                            setReviewerEmails((previous) => ({
                              ...previous,
                              [res.id]: event.target.value,
                            }))
                          }
                          placeholder="Request a reviewer"
                          className="w-44 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                        />
                        <button
                          onClick={() =>
                            onRequestReviewer(
                              res.id,
                              reviewerEmails[res.id]?.trim() ?? '',
                            )
                          }
                          disabled={!reviewerEmails[res.id]?.trim()}
                          className="rounded-lg border border-purple-300 px-2 py-1.5 text-xs font-semibold text-purple-800 disabled:opacity-50"
                        >
                          Request
                        </button>
                      </div>
                    )}
                    {res.hasPendingReviewerRequest && (
                      <span className="text-xs text-amber-700">
                        Reviewer request awaiting moderator approval
                      </span>
                    )}
                  </div>
                  </div>
                  {historyResourceId === res.id && (
                    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                      <h4 className="text-sm font-bold text-slate-900">
                        Review history
                      </h4>
                      {historyError && (
                        <p role="alert" className="mt-2 text-xs text-rose-700">
                          {historyError}
                        </p>
                      )}
                      {loadingHistoryId === res.id ? (
                        <p className="mt-2 text-xs text-slate-500">
                          Loading history...
                        </p>
                      ) : (
                        <ol className="mt-3 space-y-3">
                          {(reviewHistory[res.id] ?? []).map((event) => (
                            <li
                              key={event.id}
                              className="border-l-2 border-slate-300 pl-3"
                            >
                              <p className="text-xs font-semibold text-slate-800">
                                {event.eventType.replaceAll('_', ' ')} ·{' '}
                                {new Date(event.createdAt).toLocaleString()}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {event.actorName || 'System'}
                                {event.targetUserName
                                  ? ` → ${event.targetUserName}`
                                  : ''}
                                {' · '}File version {event.resourceVersion}
                              </p>
                              {event.comment && (
                                <p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">
                                  {event.comment}
                                </p>
                              )}
                            </li>
                          ))}
                          {reviewHistory[res.id]?.length === 0 && (
                            <li className="text-xs text-slate-500">
                              No review events yet.
                            </li>
                          )}
                        </ol>
                      )}
                    </section>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
