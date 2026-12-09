'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Resource } from '@/types';
import { CloseIcon, DownloadIcon, CheckBadgeIcon, FileTextIcon } from './icons';

interface ResourcePreviewModalProps {
  resource: Resource | null;
  onClose: () => void;
  onDownload: (resource: Resource) => void;
}

export function ResourcePreviewModal({
  resource,
  onClose,
  onDownload,
}: ResourcePreviewModalProps) {
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [downloaded, setDownloaded] = useState<boolean>(false);
  const totalPages = 8;

  const triggerDownload = (res: Resource) => {
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2200);
    onDownload(res);
  };

  return (
    <AnimatePresence>
      {resource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 440, damping: 30 }}
            className="mic-window relative z-10 flex flex-col w-full max-w-4xl max-h-[92vh] rounded-2xl overflow-hidden"
          >
            {/* Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b-2 border-[var(--border-main)] bg-[var(--bg-elevated)]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-surface)] text-[var(--accent-primary)]">
                  <FileTextIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-extrabold text-[var(--accent-primary-text)] bg-[var(--accent-primary)] px-2.5 py-0.5 rounded">
                      {resource.subjectCode}
                    </span>
                    <span className="font-mono text-xs font-bold text-[var(--text-sub)]">
                      Module {resource.moduleNumber} • {resource.resourceType}
                    </span>
                    {resource.isVerified && (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-extrabold text-[#22C55E] bg-[#22C55E]/15 border border-[#22C55E]/40 px-2 py-0.5 rounded">
                        <CheckBadgeIcon className="w-3.5 h-3.5" /> Verified
                      </span>
                    )}
                  </div>
                  <h2 className="mt-0.5 text-base font-bold text-[var(--text-main)] line-clamp-1">
                    {resource.title}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerDownload(resource)}
                  className={`mic-btn-tactile inline-flex items-center gap-1.5 rounded-lg px-4 py-2 font-mono text-xs font-extrabold cursor-pointer ${
                    downloaded
                      ? 'bg-[#22C55E] text-[#09090B]'
                      : 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  }`}
                >
                  {downloaded ? (
                    <motion.span
                      initial={{ scale: 0.4 }}
                      animate={{ scale: [1.25, 1] }}
                      transition={{ type: 'spring', stiffness: 520, damping: 18 }}
                    >
                      ✓ SAVED ({resource.fileSize})
                    </motion.span>
                  ) : (
                    <>
                      <DownloadIcon className="w-4 h-4" />
                      Download ({resource.fileSize})
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 text-[var(--text-sub)] hover:text-[var(--text-main)] rounded-lg bg-[var(--bg-surface)] border-2 border-[var(--border-main)] cursor-pointer"
                >
                  <CloseIcon className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Preview Content Area */}
            <div className="flex-1 overflow-y-auto p-6 bg-[var(--bg-page)] flex flex-col items-center">
              <div className="w-full max-w-2xl bg-[var(--bg-surface)] rounded-2xl border-2 border-[var(--border-main)] p-8 sm:p-10 min-h-[480px] flex flex-col justify-between">
                <div className="space-y-6">
                  <div className="border-b-2 border-[var(--border-main)]/40 pb-5 text-center space-y-2">
                    <div className="text-[10px] font-mono uppercase tracking-widest text-[var(--text-sub)]">
                      VIT Academic Study &amp; Exam Vault • MIC Development
                    </div>
                    <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-main)] tracking-tight">
                      {resource.title}
                    </h1>
                    <p className="text-xs font-semibold text-[var(--text-sub)]">
                      {resource.subjectName} ({resource.subjectCode}) • Module{' '}
                      {resource.moduleNumber}
                    </p>
                    {resource.academicYear && (
                      <div className="inline-block mt-1 font-mono text-xs font-extrabold text-[#F97316] bg-[#F97316]/15 border border-[#F97316]/40 px-3 py-1 rounded-md">
                        {resource.academicYear}{' '}
                        {resource.slot ? `• Slot ${resource.slot}` : ''}
                      </div>
                    )}
                  </div>

                  <div className="space-y-4 text-xs sm:text-sm text-[var(--text-sub)] leading-relaxed">
                    <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-main)]/50 text-xs">
                      <span className="font-extrabold text-[var(--text-main)]">
                        Resource Summary:{' '}
                      </span>
                      {resource.description}
                    </div>

                    <div className="space-y-2.5">
                      <h4 className="font-bold text-[var(--text-main)] text-sm">
                        Section {currentPage}.1: Core Concepts &amp; Exam Focus
                      </h4>
                      <p>
                        In this section of Module {resource.moduleNumber}, review the
                        key definitions, derivations, and problem-solving patterns
                        frequently tested in VIT CAT-1, CAT-2, and FAT examinations.
                      </p>
                      <div className="p-3.5 bg-[#3B82F6]/15 rounded-xl border-l-4 border-[#3B82F6] text-xs font-mono text-[var(--text-main)]">
                        Key Verification Note: Cross-checked against VIT syllabus
                        outcomes for AY 2026–27.
                      </div>
                    </div>
                  </div>
                </div>

                {/* Pagination Controls */}
                <div className="mt-8 pt-4 border-t border-[var(--border-main)]/40 flex items-center justify-between text-xs text-[var(--text-sub)]">
                  <span>
                    Uploader: <strong className="text-[var(--text-main)]">{resource.uploaderName}</strong> ({resource.uploaderRegNo})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1 rounded-lg border border-[var(--border-main)] bg-[var(--bg-elevated)] font-mono font-bold text-[var(--text-main)] disabled:opacity-40 cursor-pointer"
                    >
                      Prev
                    </button>
                    <span className="font-mono font-bold text-[var(--text-main)]">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="px-3 py-1 rounded-lg border border-[var(--border-main)] bg-[var(--bg-elevated)] font-mono font-bold text-[var(--text-main)] disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 bg-[var(--bg-elevated)] border-t-2 border-[var(--border-main)] flex flex-wrap items-center justify-between text-xs text-[var(--text-sub)]">
              <div className="flex items-center gap-3 font-mono">
                <span>
                  Format: <strong className="uppercase text-[var(--text-main)]">{resource.fileFormat}</strong>
                </span>
                <span>•</span>
                <span>
                  Size: <strong className="text-[var(--text-main)]">{resource.fileSize}</strong>
                </span>
                <span>•</span>
                <span>
                  Downloads: <strong className="text-[var(--text-main)]">{resource.downloadCount}</strong>
                </span>
              </div>
              <div className="font-mono text-[11px]">
                MIC VIT-Prep Document Viewer
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}