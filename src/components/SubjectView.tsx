'use client';

import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Subject,
  Resource,
  ResourceType,
} from '@/types';
import { isResourceId, resourceDownloadPath } from '@/lib/resource-url';
import {
  FileTextIcon,
  CheckBadgeIcon,
  DownloadIcon,
  EyeIcon,
  FilterIcon,
  FlagIcon,
  SparklesIcon,
} from './icons';

interface SubjectViewProps {
  subject: Subject;
  resources: Resource[];
  onBack: () => void;
  onPreviewResource: (resource: Resource) => void;
  onReportResource: (resource: Resource) => void;
  onOpenUploadForSubject: (subject: Subject, moduleNumber: number) => void;
}

export function SubjectView({
  subject,
  resources,
  onBack,
  onPreviewResource,
  onReportResource,
  onOpenUploadForSubject,
}: SubjectViewProps) {
  const [selectedModule, setSelectedModule] = useState<number | 'all'>('all');
  const [selectedType, setSelectedType] = useState<ResourceType | 'all'>('all');
  const [selectedSlot, setSelectedSlot] = useState<string>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [onlyReviewed, setOnlyReviewed] = useState(false);
  const [downloadedIds, setDownloadedIds] = useState<Record<string, boolean>>({});

  // Filter approved resources for this subject
  const subjectResources = resources.filter(
    (r) =>
      r.subjectId === subject.id &&
      (r.status === 'APR' || r.status === 'ARC')
  );

  const reviewedCount = subjectResources.filter((r) => r.isVerified).length;

  const availableSlots = useMemo(() => {
    return Array.from(
      new Set(
        subjectResources
          .filter((r) => r.slot)
          .map((r) => r.slot as string)
      )
    ).sort();
  }, [subjectResources]);

  const availableYears = useMemo(() => {
    return Array.from(
      new Set(
        subjectResources
          .filter((r) => r.academicYear)
          .map((r) => r.academicYear as string)
      )
    );
  }, [subjectResources]);

  const filteredResources = subjectResources.filter((r) => {
    if (selectedModule !== 'all' && r.moduleNumber !== selectedModule) return false;
    if (selectedType !== 'all' && r.resourceType !== selectedType) return false;
    if (selectedSlot !== 'all' && r.slot !== selectedSlot) return false;
    if (selectedYear !== 'all' && r.academicYear !== selectedYear) return false;
    if (onlyReviewed && !r.isVerified) return false;
    return true;
  });

  const resourceTypes: (ResourceType | 'all')[] = [
    'all',
    'PYQ',
    'Notes',
    'PPT',
    'Tutorial Sheet',
  ];

  const getExamOrTypeBadgeStyle = (res: Resource) => {
    const tag = `${res.academicYear || ''} ${res.resourceType}`.toUpperCase();
    if (tag.includes('CAT-1') || tag.includes('CAT 1')) {
      return 'border-[#3B82F6]/50 bg-[#3B82F6]/15 text-[#3B82F6]';
    }
    if (tag.includes('CAT-2') || tag.includes('CAT 2') || res.resourceType === 'Tutorial Sheet') {
      return 'border-[#D9B200]/60 bg-[#FACC15]/20 text-[var(--text-main)]';
    }
    if (tag.includes('FAT') || res.resourceType === 'PYQ') {
      return 'border-[#F97316]/50 bg-[#F97316]/15 text-[#F97316]';
    }
    return 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]';
  };

  const currentModuleData =
    selectedModule === 'all'
      ? null
      : subject.modules.find((m) => m.moduleNumber === selectedModule);

  const handleDownload = async (resource: Resource) => {
    setDownloadedIds((prev) => ({ ...prev, [resource.id]: true }));
    setTimeout(() => {
      setDownloadedIds((prev) => ({ ...prev, [resource.id]: false }));
    }, 2200);

    const rawUrl = resource.fileUrl || '';
    const isMegaUrl = rawUrl.includes('mega.nz') || rawUrl.includes('mega.io');
    const resolvedPdfUrl = isMegaUrl
      ? `/api/preview?url=${encodeURIComponent(rawUrl)}`
      : rawUrl.includes('drive.google.com/file/d/')
      ? rawUrl.replace(/\/view(\?.*)?$/, '/preview')
      : rawUrl;

    if (!resolvedPdfUrl) {
      alert(`Downloading "${resource.title}" (${resource.fileSize})`);
      return;
    }

    try {
      const response = await fetch(resolvedPdfUrl);
      if (!response.ok) throw new Error('PDF stream unavailable');
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(
        new Blob([blob], { type: 'application/pdf' })
      );

      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `${resource.subjectCode}-${resource.title.replace(/[^a-z0-9-_]+/gi, '_')}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch {
      window.open(resolvedPdfUrl, '_blank', 'noopener,noreferrer');
    }
  };

   
  const uploadModule = selectedModule === 'all' ? 1 : selectedModule;

  const hasActiveFilters =
    selectedModule !== 'all' ||
    selectedType !== 'all' ||
    selectedSlot !== 'all' ||
    selectedYear !== 'all' ||
    onlyReviewed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="mic-btn-tactile inline-flex items-center gap-2 rounded-lg bg-[var(--bg-surface)] px-4 py-2 font-mono text-xs font-extrabold text-[var(--text-main)] cursor-pointer"
        >
          <span>←</span>
          BACK TO FOLDERS
        </button>

        <button
          type="button"
          onClick={() => onOpenUploadForSubject(subject, uploadModule)}
          className="mic-btn-tactile inline-flex items-center gap-2 rounded-lg bg-[#22C55E] px-4 py-2 font-mono text-xs font-extrabold text-[#09090B] hover:bg-[#4ADE80] cursor-pointer"
        >
          <span>+</span>
          UPLOAD FOR {subject.code}
        </button>
      </div>

      <section className="mic-window overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--border-main)] bg-[var(--bg-elevated)] px-5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-[#F97316]" />
            <span className="h-3 w-3 rounded-full bg-[#FACC15]" />
            <span className="h-3 w-3 rounded-full bg-[#3B82F6]" />
            <span className="h-3 w-3 rounded-full bg-[#22C55E]" />
            <span className="ml-2 font-mono text-[11px] font-bold text-[var(--text-sub)]">
              ~/mic-vit/courses/{subject.code.toLowerCase()}
            </span>
          </div>
          <span className="font-mono text-[11px] font-extrabold text-[#22C55E]">
            {reviewedCount} REVIEWED FILES
          </span>
        </div>

        <div className="p-6 sm:p-8 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-3xl space-y-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-[var(--border-main)] bg-[var(--accent-primary)] px-3 py-1 font-mono text-xs font-extrabold text-[var(--accent-primary-text)]">
                {subject.code}
              </span>
              <span className="rounded-md border border-[#3B82F6]/50 bg-[#3B82F6]/15 px-3 py-1 font-mono text-xs font-extrabold text-[#3B82F6]">
                {subject.credits} Credits
              </span>
              <span className="rounded-md border border-[var(--border-main)]/40 bg-[var(--bg-elevated)] px-3 py-1 font-mono text-xs font-bold text-[var(--text-sub)]">
                {subject.department}
              </span>
            </div>

            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-main)] sm:text-3xl">
                {subject.name}
              </h1>
              <p className="mt-2 max-w-2xl text-sm font-medium leading-relaxed text-[var(--text-sub)]">
                {subject.description}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:w-64">
            <div className="rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-elevated)] p-4">
              <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-sub)]">
                Total Files
              </p>
              <p className="mt-1 font-mono text-3xl font-extrabold text-[var(--text-main)]">
                {subjectResources.length}
              </p>
            </div>

            <div className="rounded-xl border-2 border-[#22C55E]/60 bg-[#22C55E]/15 p-4">
              <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#22C55E]">
                Reviewed
              </p>
              <p className="mt-1 font-mono text-3xl font-extrabold text-[#22C55E]">
                {reviewedCount}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-2.5">
        <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-[var(--text-sub)]">
          Browse by Syllabus Module
        </h2>

        <div className="mic-window rounded-2xl p-2.5">
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedModule('all')}
              aria-pressed={selectedModule === 'all'}
              className={`shrink-0 rounded-xl border-2 px-4 py-2.5 font-mono text-xs font-extrabold transition-colors cursor-pointer ${
                selectedModule === 'all'
                  ? 'border-[var(--border-main)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'border-[var(--border-main)]/40 bg-[var(--bg-elevated)] text-[var(--text-sub)] hover:text-[var(--text-main)]'
              }`}
            >
              ALL MODULES ({subjectResources.length})
            </button>

            {subject.modules.map((mod) => {
              const count = subjectResources.filter(
                (r) => r.moduleNumber === mod.moduleNumber
              ).length;
              const selected = selectedModule === mod.moduleNumber;

              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setSelectedModule(mod.moduleNumber)}
                  aria-pressed={selected}
                  className={`shrink-0 rounded-xl border-2 px-4 py-2 text-left text-xs font-bold transition-colors cursor-pointer ${
                    selected
                      ? 'border-[var(--border-main)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                      : 'border-[var(--border-main)]/40 bg-[var(--bg-elevated)] text-[var(--text-main)] hover:border-[var(--accent-primary)]'
                  }`}
                >
                  <span className="block font-mono font-extrabold">
                    Module {mod.moduleNumber} ({count})
                  </span>
                  <span
                    className={`mt-0.5 block max-w-44 truncate text-[11px] font-medium ${
                      selected ? 'opacity-85' : 'text-[var(--text-sub)]'
                    }`}
                  >
                    {mod.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {currentModuleData && (
        <section className="mic-window rounded-2xl p-4">
          <div className="flex items-center gap-2 font-mono text-xs font-extrabold text-[var(--text-main)]">
            <SparklesIcon className="h-4 w-4 text-[var(--accent-primary)]" />
            MODULE {currentModuleData.moduleNumber} SYLLABUS TOPICS
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {currentModuleData.topics.map((topic, index) => (
              <span
                key={index}
                className="rounded-lg border border-[var(--border-main)]/50 bg-[var(--bg-elevated)] px-3 py-1 text-xs font-bold text-[var(--text-main)]"
              >
                {topic}
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <div className="mic-window rounded-2xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs font-extrabold text-[var(--text-main)]">
              <FilterIcon className="h-4 w-4 text-[var(--accent-primary)]" />
              FILTER RESOURCES
            </div>

            <span className="font-mono text-xs font-bold text-[var(--text-sub)]">
              {filteredResources.length} matching files
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {resourceTypes.map((type) => {
              const count =
                type === 'all'
                  ? subjectResources.length
                  : subjectResources.filter((r) => r.resourceType === type).length;
              const selected = selectedType === type;

              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setSelectedType(type)}
                  className={`rounded-lg border-2 px-3 py-1 font-mono text-xs font-extrabold transition-colors cursor-pointer ${
                    selected
                      ? 'border-[var(--border-main)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                      : 'border-[var(--border-main)]/40 bg-[var(--bg-elevated)] text-[var(--text-sub)] hover:text-[var(--text-main)]'
                  }`}
                >
                  {type === 'all' ? 'All Types' : type} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-dashed border-[var(--border-main)]/40 pt-3">
            {availableSlots.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs font-bold text-[var(--text-sub)]">
                  SLOT:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSlot('all')}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-extrabold transition-colors cursor-pointer ${
                    selectedSlot === 'all'
                      ? 'border-[var(--border-main)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                      : 'border-[var(--border-main)]/40 bg-[var(--bg-elevated)] text-[var(--text-sub)]'
                  }`}
                >
                  All
                </button>
                {availableSlots.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                    className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-extrabold transition-colors cursor-pointer ${
                      selectedSlot === slot
                        ? 'border-[var(--border-main)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                        : 'border-[var(--border-main)]/40 bg-[var(--bg-elevated)] text-[var(--text-main)]'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            )}

            {availableYears.length > 0 && (
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="exam-year-select"
                  className="font-mono text-xs font-bold text-[var(--text-sub)]"
                >
                  TERM:
                </label>
                <select
                  id="exam-year-select"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="rounded-lg border-2 border-[var(--border-main)]/50 bg-[var(--bg-elevated)] px-3 py-1 font-mono text-xs font-extrabold text-[var(--text-main)] outline-none cursor-pointer"
                >
                  <option value="all">All Terms</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2 font-mono text-xs font-bold text-[var(--text-main)]">
              <input
                type="checkbox"
                checked={onlyReviewed}
                onChange={(e) => setOnlyReviewed(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--border-main)] accent-[#22C55E]"
              />
              Reviewed only
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSelectedModule('all');
                  setSelectedType('all');
                  setSelectedSlot('all');
                  setSelectedYear('all');
                  setOnlyReviewed(false);
                }}
                className="ml-auto font-mono text-xs font-extrabold text-[#F97316] hover:underline cursor-pointer"
              >
                [Reset all]
              </button>
            )}
          </div>
        </div>

        {filteredResources.length === 0 ? (
          <div className="mic-window rounded-2xl px-6 py-12 text-center">
            <FileTextIcon className="mx-auto h-10 w-10 text-[var(--accent-primary)]" />
            <h3 className="mt-3 text-base font-bold text-[var(--text-main)]">
              No resources match these filters
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-xs text-[var(--text-sub)]">
              Try resetting your slot or exam filters, or upload a paper for this module.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {filteredResources.map((res) => {
              const isDownloaded = Boolean(downloadedIds[res.id]);

              return (
                <article
                  key={res.id}
                  className="mic-card-tactile group flex flex-col justify-between rounded-2xl p-5"
                >
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-2.5 py-0.5 font-mono text-[11px] font-extrabold ${getExamOrTypeBadgeStyle(
                            res
                          )}`}
                        >
                          {res.academicYear || res.resourceType}
                        </span>

                        {res.slot && (
                          <span className="rounded-md border border-[var(--border-main)]/40 bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[var(--text-main)]">
                            {res.slot}
                          </span>
                        )}

                        <span className="rounded-md bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[var(--text-sub)]">
                          Mod {res.moduleNumber}
                        </span>
                      </div>

                      {res.isVerified && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#22C55E]/50 bg-[#22C55E]/15 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#22C55E]">
                          <CheckBadgeIcon className="h-3.5 w-3.5" />
                          Reviewed
                        </span>
                      )}
                    </div>

                    <div>
                      <h3 className="text-base font-bold leading-snug text-[var(--text-main)] group-hover:text-[var(--accent-primary)] transition-colors">
                        {res.title}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-sub)]">
                        {res.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] font-semibold text-[var(--text-sub)]">
                      <span className="rounded border border-[var(--border-main)]/40 bg-[var(--bg-elevated)] px-2 py-0.5 font-bold uppercase text-[var(--text-main)]">
                        {res.fileFormat}
                      </span>
                      <span>{res.fileSize}</span>
                      <span>•</span>
                      <span>By {res.uploaderName}</span>
                      <span className="rounded border border-[var(--border-main)]/40 bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-sub)]">
                        {res.source === 'mongodb-dropbox'
                          ? 'MongoDB + Dropbox'
                          : 'MongoDB + B2'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t-2 border-[var(--border-main)]/30 pt-3.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onPreviewResource(res)}
                        disabled={
                          !isResourceId(res.id) ||
                          res.fileFormat !== 'pdf' ||
                          !res.canPreview
                        }
                        className="mic-btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] px-3.5 py-1.5 font-mono text-xs font-extrabold text-[var(--text-main)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                      >
                        <EyeIcon className="h-3.5 w-3.5" />
                        Preview
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (
                            !isResourceId(res.id) ||
                            res.fileFormat !== 'pdf' ||
                            !res.canPreview
                          ) {
                            return;
                          }
                          window.open(
                            resourceDownloadPath(
                              res.id,
                              'PV',
                              res.source === 'mongodb-dropbox'
                                ? 'mongodb-dropbox'
                                : 'mongodb-b2',
                            ),
                            '_blank',
                            'noopener,noreferrer',
                          );
                        }}
                        disabled={
                          !isResourceId(res.id) ||
                          res.fileFormat !== 'pdf' ||
                          !res.canPreview
                        }
                        className="mic-btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] px-3.5 py-1.5 font-mono text-xs font-extrabold text-[var(--text-main)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                        title="Open PDF in a new tab"
                      >
                        Open
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!isResourceId(res.id) || !res.canDownload) return;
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
                          handleDownload(res);
                        }}
                        disabled={!isResourceId(res.id) || !res.canDownload}
                        className={`mic-btn-tactile inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-mono text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer ${
                          isDownloaded
                            ? 'bg-[#22C55E] text-[#09090B]'
                            : 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                        }`}
                      >
                        {isDownloaded ? (
                          <motion.span
                            initial={{ scale: 0.5 }}
                            animate={{ scale: [1.25, 1] }}
                            transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                            className="inline-flex items-center gap-1"
                          >
                            ✓ SAVED
                          </motion.span>
                        ) : (
                          <>
                            <DownloadIcon className="h-3.5 w-3.5" />
                            Download
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onReportResource(res)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-mono text-xs font-bold text-[var(--text-sub)] transition-colors hover:bg-[#F97316]/15 hover:text-[#F97316] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                      title="Report incorrect or duplicate resource"
                    >
                      <FlagIcon className="h-3.5 w-3.5" />
                      Report
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}