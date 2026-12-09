'use client';

import React, { useEffect, useState } from 'react';
import { Resource } from '@/types';
import { isResourceId, resourceDownloadPath } from '@/lib/resource-url';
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

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200 ${
        isFullscreen ? 'p-0' : 'p-4'
      }`}
    >
      <div
        className={`relative flex flex-col w-full bg-white shadow-2xl overflow-hidden border border-slate-200 ${
          isFullscreen
            ? 'h-full max-w-none rounded-none'
            : 'max-w-4xl max-h-[92vh] rounded-3xl'
        }`}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
              <FileTextIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                  {resource.subjectCode}
                </span>
                <span className="text-xs font-semibold text-slate-500">
                  Module {resource.moduleNumber} • {resource.resourceType}
                </span>
                {resource.isVerified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    <CheckBadgeIcon className="w-3.5 h-3.5" /> Verified
                  </span>
                )}
              </div>
              <h2 className="text-base font-bold text-slate-900 line-clamp-1">
                {resource.title}
              </h2>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => onDownload(resource)}
              disabled={!previewUrl || resource.canDownload !== true}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
            >
              <DownloadIcon className="w-4 h-4" />
              Download ({resource.fileSize})
            </button>
            <button
              type="button"
              onClick={() => setIsFullscreen((current) => !current)}
              className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200"
            >
              {isFullscreen ? 'Exit full screen' : 'Full screen'}
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200 transition-colors"
              aria-label="Close preview"
            >
              <CloseIcon className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 bg-slate-100 p-3 sm:p-5">
          {previewState === 'loading' && (
            <div className="flex h-full min-h-80 items-center justify-center text-sm text-slate-600">
              Checking PDF access…
            </div>
          )}
          {previewState === 'error' && (
            <div
              className="flex h-full min-h-80 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-800"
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
              className="h-full min-h-80 w-full rounded-xl border border-slate-200 bg-white"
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

        <div className="px-6 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <span>
              Format: <strong className="uppercase text-slate-700">{resource.fileFormat}</strong>
            </span>
            <span>•</span>
            <span>
              File Size: <strong className="text-slate-700">{resource.fileSize}</strong>
            </span>
            <span>•</span>
            <span>
              Uploader: <strong className="text-slate-700">{resource.uploaderName}</strong>
            </span>
          </div>
          <div className="text-[11px] text-slate-400">
            Served through the authorized VITPrep resource URL
          </div>
        </div>
      </div>
    </div>
  );
}
