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
  onDeleteDraft: (resourceId: string) => Promise<void>;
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
  onDeleteDraft,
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

  const statCards = [
    {
      label: 'Total Uploads',
      value: myResources.length,
      accent: 'text-[var(--text-main)]',
    },
    {
      label: 'Published',
      value: approvedCount,
      accent: 'text-[#22C55E]',
    },
    {
      label: 'In Review Queue',
      value: pendingCount,
      accent: 'text-[#FACC15]',
    },
    {
      label: 'Action Required',
      value: rejectedCount + changesCount,
      accent: 'text-[#F97316]',
    },
  ];

  return (
    <div className="space-y-6">
      {invitations.length > 0 && (
        <section className="mic-window rounded-2xl p-5">
          <h2 className="text-sm font-bold text-[var(--text-main)]">
            Review invitations
          </h2>
          <div className="mt-3 space-y-2">
            {invitations.map((invitation) => (
              <div
                key={invitation.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-main)]/50 bg-[var(--bg-elevated)] p-3"
              >
                <div>
                  <p className="text-sm font-semibold text-[var(--text-main)]">
                    {invitation.title}
                  </p>
                  <p className="font-mono text-xs text-[var(--text-sub)]">
                    {invitation.subjectCode} · Module {invitation.moduleNumber}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onRespondToInvitation(invitation, 'accept')}
                    className="mic-btn-tactile rounded-lg bg-[#22C55E] px-3 py-1.5 font-mono text-xs font-extrabold text-[#09090B] cursor-pointer"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => onRespondToInvitation(invitation, 'decline')}
                    className="mic-btn-tactile rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs font-extrabold text-[var(--text-main)] cursor-pointer"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="mic-window rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-md border border-[#3B82F6]/50 bg-[#3B82F6]/15 px-3 py-1 font-mono text-xs font-extrabold text-[#3B82F6]">
              <CheckBadgeIcon className="h-4 w-4" />
              CONTRIBUTOR DASHBOARD
            </div>

            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-main)] sm:text-3xl">
                My Submissions &amp; Status
              </h1>
              <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-[var(--text-sub)] sm:text-sm">
                Track review progress, read moderator feedback, and monitor your contributions.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenUpload}
            className="mic-btn-tactile inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#22C55E] px-5 py-2.5 font-mono text-xs font-extrabold text-[#09090B] hover:bg-[#4ADE80] cursor-pointer"
          >
            <UploadCloudIcon className="h-4 w-4" />
            Upload New Resource
          </button>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {statCards.map((stat) => (
          <div
            key={stat.label}
            className="mic-window rounded-2xl p-4 sm:p-5"
          >
            <div className={`font-mono text-2xl font-extrabold tracking-tight sm:text-3xl ${stat.accent}`}>
              {stat.value}
            </div>
            <div className="mt-1 font-mono text-xs font-bold text-[var(--text-sub)]">
              {stat.label}
            </div>
          </div>
        ))}
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between px-1">
          <div>
            <h2 className="text-base font-bold text-[var(--text-main)]">
              Submitted Resources
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-sub)]">
              View your uploaded materials and their moderation status.
            </p>
          </div>

          <span className="w-fit rounded-md border border-[var(--border-main)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs font-extrabold text-[var(--text-main)]">
            {myResources.length} Resources
          </span>
        </div>

        {myResources.length === 0 ? (
          <div className="mic-window rounded-2xl p-10 text-center sm:p-14">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border-main)] bg-[var(--bg-elevated)] text-[var(--accent-primary)]">
              <FileTextIcon className="h-6 w-6" />
            </div>

            <h3 className="mt-4 text-sm font-bold text-[var(--text-main)]">
              No uploads yet
            </h3>

            <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-[var(--text-sub)]">
              Share your notes, faculty slides, or previous-year question papers with the VIT community.
            </p>

            <button
              type="button"
              onClick={onOpenUpload}
              className="mic-btn-tactile mt-5 inline-flex items-center gap-2 rounded-lg bg-[#22C55E] px-5 py-2.5 font-mono text-xs font-extrabold text-[#09090B] cursor-pointer"
            >
              <UploadCloudIcon className="h-4 w-4" />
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
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#22C55E] px-2.5 py-0.5 font-mono text-xs font-extrabold">
                        <CheckBadgeIcon className="w-3.5 h-3.5" />
                        Published
                      </span>
                    );
                  case 'DFT':
                    return (
                      <span className="inline-flex items-center rounded-md bg-[var(--bg-elevated)] border border-[var(--border-main)]/50 text-[var(--text-sub)] px-2.5 py-0.5 font-mono text-xs font-extrabold">
                        Draft
                      </span>
                    );
                  case 'PND':
                    return (
                      <span className="inline-flex items-center rounded-md bg-[#FACC15]/15 border border-[#FACC15]/40 text-[#FACC15] px-2.5 py-0.5 font-mono text-xs font-extrabold">
                        Under Moderator Review
                      </span>
                    );
                  case 'CHG':
                    return (
                      <span className="inline-flex items-center rounded-md bg-[#3B82F6]/15 border border-[#3B82F6]/40 text-[#3B82F6] px-2.5 py-0.5 font-mono text-xs font-extrabold">
                        Changes Requested
                      </span>
                    );
                  case 'REJ':
                    return (
                      <span className="inline-flex items-center rounded-md bg-[#F97316]/15 border border-[#F97316]/40 text-[#F97316] px-2.5 py-0.5 font-mono text-xs font-extrabold">
                        Rejected
                      </span>
                    );
                  case 'WDR':
                    return (
                      <span className="inline-flex items-center rounded-md bg-[var(--bg-elevated)] border border-[var(--border-main)]/50 text-[var(--text-sub)] px-2.5 py-0.5 font-mono text-xs font-extrabold">
                        Withdrawn
                      </span>
                    );
                  default:
                    return null;
                }
              };

              return (
                <article
                  key={res.id}
                  className="mic-card-tactile rounded-2xl p-4 sm:p-5 space-y-2"
                >
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-[var(--border-main)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-xs font-extrabold text-[var(--accent-primary)]">
                        {res.subjectCode}
                      </span>

                      <span className="rounded-md bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--text-sub)]">
                        Module {res.moduleNumber}
                      </span>

                      <span className="rounded-md bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--text-sub)]">
                        {res.resourceType}
                      </span>

                      {getStatusBadge()}
                    </div>

                    <div>
                      <h3 className="break-words text-sm font-bold text-[var(--text-main)] sm:text-base">
                        {res.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--text-sub)]">
                        {res.description}
                      </p>
                    </div>

                    {res.moderatorNotes && (
                      <div className="rounded-xl border border-[var(--border-main)]/50 bg-[var(--bg-elevated)] p-3 text-xs leading-relaxed">
                        <strong className="text-[var(--text-main)]">
                          Moderator Feedback:{' '}
                        </strong>
                        <span className="text-[var(--text-sub)]">
                          {res.moderatorNotes}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap shrink-0 items-center gap-2 border-t border-[var(--border-main)]/30 pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
                    <button
                      type="button"
                      onClick={() => onPreviewResource(res)}
                      disabled={!res.canPreview}
                      className="mic-btn-tactile inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--bg-elevated)] px-4 py-2 font-mono text-xs font-extrabold text-[var(--text-main)] md:w-auto disabled:opacity-50 cursor-pointer"
                    >
                      <EyeIcon className="h-4 w-4" />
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
                    {res.status === 'DFT' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              `Delete "${res.title}" and its uploaded file? This cannot be undone.`,
                            )
                          ) {
                            void onDeleteDraft(res.id);
                          }
                        }}
                        className="rounded-xl border border-red-300 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        Delete draft
                      </button>
                    )}
                    {(res.status === 'DFT' || res.status === 'CHG') && (
                      <label className="cursor-pointer rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">
                        Replace file
                        <input
                          type="file"
                          className="sr-only"
                          accept=".pdf,.ppt,.pptx,.doc,.docx,.xlsx,.odt,.odp,.ods,.png,.jpg,.jpeg,.webp"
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
              </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}