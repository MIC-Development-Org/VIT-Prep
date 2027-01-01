'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Resource } from '@/types';
import { isResourceId, resourceDownloadPath } from '@/lib/resource-url';
import { isOfficePreviewFormat } from '@/lib/file-formats';
import { PdfJsViewer } from './PdfJsViewer';
import { OfficePreview } from './OfficePreview';

// ==========================================
// Embedded Icon Components for PDF Toolbar
// ==========================================
function FileTextIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  );
}

function CheckBadgeIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24">
      <path fillRule="evenodd" d="M8.603 3.799A4.49 4.49 0 0112 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 013.498 1.307 4.491 4.491 0 011.307 3.497A4.49 4.49 0 0121.75 12a4.49 4.49 0 01-1.549 3.397 4.491 4.491 0 01-1.307 3.497 4.491 4.491 0 01-3.497 1.307A4.49 4.49 0 0112 21.75a4.49 4.49 0 01-3.397-1.549 4.49 4.49 0 01-3.498-1.306 4.491 4.491 0 01-1.307-3.498A4.49 4.49 0 012.25 12c0-1.357.6-2.573 1.549-3.397a4.49 4.49 0 011.307-3.497 4.49 4.49 0 013.497-1.307zm7.007 6.387a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z" clipRule="evenodd" />
    </svg>
  );
}

function DownloadIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
    </svg>
  );
}

function CloseIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}

// ==========================================
// Main Component
// ==========================================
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
  const modalContainerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const previewUrl =
    resource && isResourceId(resource.id)
      ? resourceDownloadPath(
          resource.id,
          'PV',
          resource.source === 'mongodb-dropbox'
            ? 'mongodb-dropbox'
            : 'mongodb-b2',
        )
      : null;

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (modalContainerRef.current) {
          await modalContainerRef.current.requestFullscreen();
        }
      } else {
        await document.exitFullscreen();
      }
    } catch (err) {
      console.error('Fullscreen toggle failed:', err);
    }
  };

  if (!resource) return null;
  const hasSupportedPreviewFormat =
    resource.fileFormat === 'pdf' || isOfficePreviewFormat(resource.fileFormat);
  const isPreviewable = Boolean(
    previewUrl && hasSupportedPreviewFormat && resource.canPreview === true,
  );
  const errorMessage = !isPreviewable
    ? !hasSupportedPreviewFormat
      ? 'This file format is not supported for preview.'
      : 'You do not have permission to preview this resource.'
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
    >
      <div
        ref={modalContainerRef}
        className={`relative flex flex-col w-full bg-[var(--bg-surface)] text-[var(--text-main)] transition-all overflow-hidden border-2 border-[var(--border-main)] shadow-[6px_6px_0_var(--shadow-color)] ${
          isFullscreen
            ? 'h-screen w-screen rounded-none'
            : 'max-w-5xl h-[92vh] rounded-3xl'
        }`}
      >
        {/* Top Header Bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b-2 border-[var(--border-main)] bg-[var(--bg-surface)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#3B82F6]/15 text-[#3B82F6] border border-[#3B82F6]/40">
              <FileTextIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="font-mono text-xs font-extrabold text-[var(--accent-primary-text)] bg-[var(--accent-primary)] px-2 py-0.5 rounded border border-[var(--border-main)]">
                  {resource.subjectCode}
                </span>
                <span className="font-mono text-xs font-semibold text-[var(--text-sub)] truncate">
                  Module {resource.moduleNumber} • {resource.resourceType}
                </span>
                {resource.isVerified && (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] font-extrabold text-[#22C55E] bg-[#22C55E]/15 px-2 py-0.5 rounded-full border border-[#22C55E]/40">
                    <CheckBadgeIcon className="w-3 h-3" /> Reviewed
                  </span>
                )}
              </div>
              <h2 className="text-sm sm:text-base font-bold text-[var(--text-main)] truncate mt-0.5">
                {resource.title}
              </h2>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <button
              type="button"
              onClick={() => onDownload(resource)}
              disabled={!previewUrl || resource.canDownload !== true}
              className="mic-btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3 sm:px-3.5 py-2 font-mono text-xs font-extrabold text-[var(--accent-primary-text)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <DownloadIcon className="w-4 h-4" />
              <span className="hidden xs:inline">Download</span>
              <span className="opacity-80">({resource.fileSize})</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="mic-btn-tactile rounded-xl bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs font-extrabold text-[var(--text-main)] cursor-pointer"
            >
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[var(--text-sub)] hover:text-[var(--text-main)] rounded-xl hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              aria-label="Close Preview"
            >
              <CloseIcon className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden bg-[var(--bg-elevated)] p-3 sm:p-5">
          {!isPreviewable && (
            <div
              className="flex h-full min-h-80 items-center justify-center rounded-xl border-2 border-[#F97316] bg-[#F97316]/10 p-6 text-center text-sm font-semibold text-[#F97316]"
              role="alert"
            >
              {errorMessage}
            </div>
          )}
          {isPreviewable && previewUrl && (
            resource.fileFormat === 'pdf' ? (
              <PdfJsViewer
                key={previewUrl}
                url={previewUrl}
                className="h-full"
                showFullscreen={false}
                fullscreenTargetRef={modalContainerRef}
              />
            ) : isOfficePreviewFormat(resource.fileFormat) ? (
              <OfficePreview
                key={previewUrl}
                url={previewUrl}
                format={resource.fileFormat}
              />
            ) : null
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between border-t-2 border-[var(--border-main)] bg-[var(--bg-surface)] px-6 py-3 text-xs text-[var(--text-sub)]">
          <div className="flex items-center gap-3 font-mono">
            <span>
              Format: <strong className="uppercase text-[var(--text-main)]">{resource.fileFormat}</strong>
            </span>
            <span>•</span>
            <span>
              File Size: <strong className="text-[var(--text-main)]">{resource.fileSize}</strong>
            </span>
            {resource.uploaderName && (
              <>
                <span>•</span>
                <span>
                  Uploader: <strong className="text-[var(--text-main)]">{resource.uploaderName}</strong>
                </span>
              </>
            )}
          </div>
          <div className="font-mono text-[11px]">
            File delivered through VIT-Prep.
          </div>
        </div>
      </div>
    </div>
  );
}