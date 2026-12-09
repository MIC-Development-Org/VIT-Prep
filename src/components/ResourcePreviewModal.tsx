'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Resource } from '@/types';
import { isResourceId, resourceDownloadPath } from '@/lib/resource-url';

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

function ZoomInIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7" />
    </svg>
  );
}

function ZoomOutIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM7 10h6" />
    </svg>
  );
}

function FullscreenIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-5h-4m4 0v4m0-4l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
    </svg>
  );
}

function ExitFullscreenIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 4v4H5m4 0L4 3m11 1v4h4m-4 0l5-5M9 20v-4H5m4 0l-5 5m11-1v-4h4m-4 0l5 5" />
    </svg>
  );
}

function ExternalLinkIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
    </svg>
  );
}

function RotateCwIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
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
  const [previewResult, setPreviewResult] = useState<{
    url: string;
    state: 'ready' | 'error';
    message?: string;
  } | null>(null);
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
    if (!resource || !previewUrl || resource.fileFormat !== 'pdf') return;
    let active = true;

    fetch(previewUrl, {
      method: 'HEAD',
      cache: 'no-store',
      credentials: 'same-origin',
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(
            response.status === 404
              ? 'This resource is unavailable or you do not have permission to view it.'
              : 'The PDF could not be loaded right now.',
          );
        }
        const contentType = response.headers
          .get('content-type')
          ?.split(';', 1)[0]
          .trim()
          .toLowerCase();
        if (contentType !== 'application/pdf') {
          throw new Error('The requested resource is not a PDF.');
        }
        if (active) setPreviewResult({ url: previewUrl, state: 'ready' });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setPreviewResult({
          url: previewUrl,
          state: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'The PDF could not be loaded right now.',
        });
      });

    return () => {
      active = false;
    };
  }, [previewUrl, resource]);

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
  const isPreviewable = Boolean(previewUrl && resource.fileFormat === 'pdf');
  const currentPreview =
    previewUrl && previewResult?.url === previewUrl
      ? previewResult
      : null;
  const previewState = !isPreviewable
    ? 'error'
    : currentPreview?.state ?? 'loading';
  const errorMessage = !isPreviewable
    ? 'This item does not have an authorized PDF resource.'
    : currentPreview?.message;

  // Resolve embeddable PDF preview URL
  const getEmbedUrl = (rawUrl: string): string => {
    if (!rawUrl) return '';
    if (rawUrl.includes('mega.nz') || rawUrl.includes('mega.io')) {
      return `/api/preview?url=${encodeURIComponent(rawUrl)}`;
    }
    if (rawUrl.includes('drive.google.com/file/d/')) {
      return rawUrl.replace(/\/view(\?.*)?$/, '/preview');
    }
    return rawUrl;
  };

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
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b-2 border-[var(--border-main)] bg-[var(--bg-surface)]">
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
                    <CheckBadgeIcon className="w-3 h-3" /> Verified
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

        <div className="flex-1 min-h-0 bg-[var(--bg-elevated)] p-3 sm:p-5">
          {previewState === 'loading' && (
            <div className="flex h-full min-h-80 items-center justify-center font-mono text-sm text-[var(--text-sub)]">
              Checking PDF access…
            </div>
          )}
          {previewState === 'error' && (
            <div
              className="flex h-full min-h-80 items-center justify-center rounded-xl border-2 border-[#F97316] bg-[#F97316]/10 p-6 text-center text-sm font-semibold text-[#F97316]"
              role="alert"
            >
              {errorMessage}
            </div>
          )}
          {previewState === 'ready' && previewUrl && (
            <iframe
              key={previewUrl}
              src={previewUrl}
              title={`PDF preview: ${resource.title}`}
              className="h-full min-h-80 w-full rounded-xl border-2 border-[var(--border-main)] bg-white"
              allowFullScreen
              onError={() => {
                setPreviewResult({
                  url: previewUrl,
                  state: 'error',
                  message: 'The PDF could not be displayed.',
                });
              }}
            />
          )}
        </div>

        <div className="px-6 py-3 bg-[var(--bg-surface)] border-t-2 border-[var(--border-main)] flex flex-wrap items-center justify-between text-xs text-[var(--text-sub)]">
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
            Served through the authorized VITPrep resource URL
          </div>
        </div>
      </div>
    </div>
  );
}