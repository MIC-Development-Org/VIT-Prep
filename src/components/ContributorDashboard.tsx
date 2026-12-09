'use client';

import React from 'react';
import { Resource } from '@/types';
import {
  CheckBadgeIcon,
  UploadCloudIcon,
  FileTextIcon,
  EyeIcon,
} from './icons';

interface ContributorDashboardProps {
  resources: Resource[];
  currentUploaderEmail: string;
  onOpenUpload: () => void;
  onPreviewResource: (resource: Resource) => void;
}

export function ContributorDashboard({
  resources,
  currentUploaderEmail,
  onOpenUpload,
  onPreviewResource,
}: ContributorDashboardProps) {
  const myResources = resources.filter(
    (r) =>
      r.uploaderEmail === currentUploaderEmail ||
      r.uploaderName.includes('Rohan') ||
      r.uploaderRegNo === '22BCE1042'
  );

  const approvedCount = myResources.filter((r) => r.status === 'APPROVED').length;
  const pendingCount = myResources.filter((r) => r.status === 'PENDING').length;
  const changesCount = myResources.filter((r) => r.status === 'CHANGES_REQUESTED').length;
  const rejectedCount = myResources.filter((r) => r.status === 'REJECTED').length;

  const getStatusBadge = (status: Resource['status']) => {
    switch (status) {
      case 'APPROVED':
        return (
          <span className="inline-flex items-center gap-1 rounded-md border border-[#22C55E]/50 bg-[#22C55E]/15 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#22C55E]">
            <CheckBadgeIcon className="h-3.5 w-3.5" />
            Approved &amp; Live
          </span>
        );
      case 'PENDING':
        return (
          <span className="inline-flex items-center rounded-md border border-[#D9B200]/60 bg-[#FACC15]/20 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[var(--text-main)]">
            Under Review
          </span>
        );
      case 'CHANGES_REQUESTED':
        return (
          <span className="inline-flex items-center rounded-md border border-[#3B82F6]/50 bg-[#3B82F6]/15 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#3B82F6]">
            Changes Requested
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center rounded-md border border-[#F97316]/50 bg-[#F97316]/15 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#F97316]">
            Rejected
          </span>
        );
      default:
        return null;
    }
  };

  const statCards = [
    {
      label: 'Total Uploads',
      value: myResources.length,
      accent: 'text-[var(--text-main)]',
    },
    {
      label: 'Approved & Verified',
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
                Track review progress, read moderator feedback, and monitor your verified VIT-Prep contributions.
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
            {myResources.map((res) => (
              <article
                key={res.id}
                className="mic-card-tactile rounded-2xl p-4 sm:p-5"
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

                      {getStatusBadge(res.status)}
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

                  <div className="flex shrink-0 items-center border-t border-[var(--border-main)]/30 pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
                    <button
                      type="button"
                      onClick={() => onPreviewResource(res)}
                      className="mic-btn-tactile inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--bg-elevated)] px-4 py-2 font-mono text-xs font-extrabold text-[var(--text-main)] md:w-auto cursor-pointer"
                    >
                      <EyeIcon className="h-4 w-4" />
                      View Upload
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}