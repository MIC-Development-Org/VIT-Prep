'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { OfficeDocumentProps } from './OfficePreview';

function renderMode(): 'worker' | 'main' {
  if (typeof Worker === 'undefined') {
    throw new Error('This browser does not support worker-based document parsing.');
  }
  return typeof OffscreenCanvas !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.transferControlToOffscreen === 'function'
    ? 'worker'
    : 'main';
}

export function OfficeDocxPreview({
  bytes,
  format,
  password,
  onError,
  onWarning,
}: OfficeDocumentProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<import('@silurus/ooxml/docx').DocxScrollViewer | null>(
    null,
  );
  const [currentPage, setCurrentPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [layoutComplete, setLayoutComplete] = useState(false);
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    let active = true;
    let viewer: import('@silurus/ooxml/docx').DocxScrollViewer | null = null;

    void (async () => {
      try {
        const ooxml = await import('@silurus/ooxml/docx');
        if (!active || !containerRef.current) return;
        const options: import('@silurus/ooxml/docx').DocxScrollViewerOptions = {
          mode: renderMode(),
          progressiveLayout: true,
          password: password || undefined,
          enableHyperlinks: false,
          background: 'transparent',
          pageShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
          onVisiblePageChange: (pageIndex, total, complete) => {
            if (!active) return;
            setCurrentPage(pageIndex + 1);
            setPageCount(total);
            setLayoutComplete(complete);
          },
          onScaleChange: (nextScale) => {
            if (active) setScale(nextScale);
          },
          onPartFailure: () => {
            if (active) onWarning();
          },
          onError: (viewerError) => active && onError(viewerError),
        };
        let odtSource: import('@silurus/ooxml/docx').ModelSource<'docx'> | undefined;
        if (format === 'odt') {
          const odtModule = await import('@silurus/ooxml-opendocument/odt');
          odtSource = odtModule.createOdt();
          if (!odtSource.claim(new Uint8Array(bytes))) {
            throw new Error('office-preview-invalid-package');
          }
          options.odt = odtSource;
        }
        viewer = new ooxml.DocxScrollViewer(containerRef.current, options);
        viewerRef.current = viewer;
        await viewer.load(bytes.slice(0));
        if (!active) return;
        setPageCount(viewer.pageCount);
        setLayoutComplete(viewer.layoutComplete);
        setReady(true);
      } catch (error) {
        if (active) onError(error);
      }
    })();

    return () => {
      active = false;
      viewerRef.current = null;
      viewer?.destroy();
    };
  }, [bytes, format, password, onError, onWarning]);

  const navigate = (pageIndex: number) => {
    const viewer = viewerRef.current;
    if (!viewer || pageIndex < 0 || pageIndex >= pageCount) return;
    viewer.scrollToPage(pageIndex, { behavior: 'smooth' });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-main)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(currentPage - 2)}
            disabled={!ready || currentPage <= 1}
            className="rounded-md bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)] disabled:opacity-40"
            aria-label="Previous page"
          >
            Previous
          </button>
          <span className="min-w-20 text-center font-mono text-xs text-[var(--text-sub)]">
            {currentPage} / {pageCount || '…'}
          </span>
          <button
            type="button"
            onClick={() => navigate(currentPage)}
            disabled={!ready || currentPage >= pageCount}
            className="rounded-md bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)] disabled:opacity-40"
            aria-label="Next page"
          >
            Next
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => viewerRef.current?.zoomOut()}
            disabled={!ready}
            className="rounded-md bg-[var(--bg-elevated)] px-2.5 py-1.5 text-sm font-bold text-[var(--text-main)] disabled:opacity-40"
            aria-label="Zoom out"
          >
            −
          </button>
          <span className="w-12 text-center font-mono text-xs text-[var(--text-sub)]">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => viewerRef.current?.zoomIn()}
            disabled={!ready}
            className="rounded-md bg-[var(--bg-elevated)] px-2.5 py-1.5 text-sm font-bold text-[var(--text-main)] disabled:opacity-40"
            aria-label="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => viewerRef.current?.fitWidth()}
            disabled={!ready}
            className="ml-1 rounded-md bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)] disabled:opacity-40"
          >
            Fit width
          </button>
          <button
            type="button"
            onClick={() => viewerRef.current?.fitPage()}
            disabled={!ready}
            className="rounded-md bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)] disabled:opacity-40"
          >
            Fit page
          </button>
        </div>
      </div>
      <div
        ref={containerRef}
        className="min-h-0 flex-1 overflow-auto rounded-xl bg-[var(--bg-elevated)]"
        aria-busy={!ready}
      >
        {!ready && !layoutComplete && (
          <p className="p-4 text-center text-sm text-[var(--text-sub)]" role="status">
            Preparing document…
          </p>
        )}
      </div>
    </div>
  );
}
