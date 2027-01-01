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

export function OfficeXlsxPreview({
  bytes,
  format,
  password,
  onError,
  onWarning,
}: OfficeDocumentProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<import('@silurus/ooxml/xlsx').XlsxViewer | null>(
    null,
  );
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    let viewer: import('@silurus/ooxml/xlsx').XlsxViewer | null = null;

    void (async () => {
      try {
        const xlsxModule = await import('@silurus/ooxml/xlsx');
        if (!active || !containerRef.current) return;
        const options: import('@silurus/ooxml/xlsx').XlsxViewerOptions = {
          mode: renderMode(),
          password: password || undefined,
          showZoomSlider: true,
          enableHyperlinks: false,
          onPartFailure: () => {
            if (active) onWarning();
          },
          onError: (viewerError) => {
            if (active) onError(viewerError);
          },
        };
        if (format === 'ods') {
          const odsModule = await import('@silurus/ooxml-opendocument/ods');
          const odsSource = odsModule.createOds();
          if (!odsSource.claim(new Uint8Array(bytes))) {
            throw new Error('office-preview-invalid-package');
          }
          options.ods = odsSource;
        }
        viewer = new xlsxModule.XlsxViewer(containerRef.current, options);
        viewerRef.current = viewer;
        await viewer.load(bytes.slice(0));
        if (active) setReady(true);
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

  return (
    <div
      ref={containerRef}
      className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-[var(--border-main)] bg-[var(--bg-surface)]"
      aria-busy={!ready}
    >
      {!ready && (
        <p className="absolute inset-0 z-10 flex items-center justify-center bg-[var(--bg-surface)]/80 text-sm text-[var(--text-sub)]" role="status">
          Preparing spreadsheet…
        </p>
      )}
    </div>
  );
}
