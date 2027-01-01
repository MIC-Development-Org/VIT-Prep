'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Resource, ResourceSource } from '@/types';
import { resourceDownloadPath } from '@/lib/resource-url';
import { useTheme } from '@/lib/use-theme';
import { PdfJsViewer } from '@/components/PdfJsViewer';

type PageState = 'loading' | 'ready' | 'unauthorized' | 'unavailable';

function isResource(value: unknown): value is Resource {
  if (!value || typeof value !== 'object') return false;
  const resource = value as Record<string, unknown>;
  return (
    typeof resource.id === 'string' &&
    typeof resource.title === 'string' &&
    typeof resource.subjectCode === 'string' &&
    typeof resource.subjectName === 'string' &&
    typeof resource.fileFormat === 'string' &&
    (resource.canPreview === undefined ||
      typeof resource.canPreview === 'boolean')
  );
}

export function PdfResourcePageClient({
  resourceId,
  source,
}: {
  resourceId: string;
  source: ResourceSource;
}) {
  const [theme, toggleTheme] = useTheme();
  const [resource, setResource] = useState<Resource | null>(null);
  const [state, setState] = useState<PageState>('loading');

  useEffect(() => {
    let active = true;
    const catalogUrl =
      source === 'mongodb-dropbox'
        ? '/api/mongodb-dropbox/resources'
        : '/api/resources';

    void fetch(catalogUrl, { cache: 'no-store', credentials: 'same-origin' })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok) {
          if (active) {
            setState(response.status === 503 ? 'unavailable' : 'unauthorized');
          }
          return;
        }
        if (!Array.isArray(result) || !result.every(isResource)) {
          throw new Error('Resource catalog returned invalid data.');
        }
        const found = result.find((item) => item.id === resourceId);
        if (!active) return;
        if (!found || found.canPreview !== true) {
          setState('unauthorized');
          return;
        }
        if (found.fileFormat !== 'pdf') {
          setState('unavailable');
          return;
        }
        setResource(found);
        setState('ready');
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error('PDF resource metadata could not be loaded.', error);
        setState('unavailable');
      });

    return () => {
      active = false;
    };
  }, [resourceId, source]);

  const subjectUrl = resource
    ? `/subject/${encodeURIComponent(resource.subjectCode.toUpperCase())}`
    : '/';

  return (
    <main className="flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-[var(--bg-page)] text-[var(--text-main)]">
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--border-main)] bg-[var(--bg-surface)] px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <Link
            href={subjectUrl}
            className="font-mono text-xs font-bold text-[var(--accent-primary)] hover:underline"
          >
            ← {resource?.subjectCode ?? 'Back to courses'}
          </Link>
          <h1 className="mt-1 truncate text-base font-bold text-[var(--text-main)]">
            {resource?.title ?? 'PDF Viewer'}
          </h1>
          {resource && (
            <p className="text-xs text-[var(--text-sub)]">
              {resource.subjectCode} · {resource.subjectName}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          className="mic-btn-tactile rounded-lg bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs font-bold text-[var(--text-main)]"
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? 'Ice Light' : 'Carbon Dark'}
        </button>
      </header>

      <section className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col overflow-hidden p-3 sm:p-5">
        {state === 'loading' && (
          <div className="mic-window flex min-h-0 flex-1 items-center justify-center rounded-xl font-mono text-sm text-[var(--text-sub)]">
            Loading resource…
          </div>
        )}
        {state === 'unauthorized' && (
          <div
            className="mic-window flex min-h-0 flex-1 items-center justify-center rounded-xl p-6 text-center text-sm font-semibold text-[#F97316]"
            role="alert"
          >
            This resource is unavailable or you do not have permission to view it.
          </div>
        )}
        {state === 'unavailable' && (
          <div
            className="mic-window flex min-h-0 flex-1 items-center justify-center rounded-xl p-6 text-center text-sm font-semibold text-[#F97316]"
            role="alert"
          >
            This PDF could not be loaded.
          </div>
        )}
        {state === 'ready' && resource && (
          <PdfJsViewer
            key={resourceDownloadPath(resource.id, 'PV', source)}
            url={resourceDownloadPath(
              resource.id,
              'PV',
              source,
            )}
            className="flex-1"
          />
        )}
      </section>
      <footer className="shrink-0 border-t-2 border-[var(--border-main)] bg-[var(--bg-surface)] px-4 py-2 text-center font-mono text-[10px] text-[var(--text-sub)]">
        VIT-Prep 2.0 · PDF Viewer
      </footer>
    </main>
  );
}
