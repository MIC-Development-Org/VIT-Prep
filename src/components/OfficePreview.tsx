'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { OfficePreviewFormat } from '@/types';
import { fileFormatFromContentType, isValidOfficePreviewPackage } from '@/lib/file-formats';
import { OfficeDocxPreview } from './OfficeDocxPreview';
import { OfficePptxPreview } from './OfficePptxPreview';
import { OfficeXlsxPreview } from './OfficeXlsxPreview';

const MAX_PREVIEW_BYTES = 25 * 1024 * 1024;

interface OfficePreviewProps {
  url: string;
  format: OfficePreviewFormat;
}

interface OfficeDocumentProps {
  bytes: ArrayBuffer;
  format: OfficePreviewFormat;
  password: string;
  onError: (error: unknown) => void;
  onWarning: () => void;
}

function getErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null;
  return typeof error.code === 'string' ? error.code : null;
}

function userFacingError(error: unknown): string {
  if (error instanceof Error && error.message === 'office-preview-too-large') {
    return 'This file exceeds the 25 MB preview limit.';
  }
  if (error instanceof Error && error.message === 'office-preview-invalid-package') {
    return 'This file is not a valid Office document package.';
  }

  switch (getErrorCode(error)) {
    case 'unsupported-encryption':
      return 'This file uses an encryption method that cannot be previewed.';
    case 'legacy-binary-format':
      return 'Legacy binary Office files are not supported for preview.';
    case 'not-ooxml':
      return 'This document is damaged or uses an unsupported format.';
    default:
      return 'This document could not be rendered. It may be damaged or use unsupported features.';
  }
}

function isPasswordError(error: unknown): boolean {
  const code = getErrorCode(error);
  return code === 'encrypted' || code === 'invalid-password';
}

async function readBoundedResponse(response: Response): Promise<ArrayBuffer> {
  const contentLength = response.headers.get('content-length');
  if (contentLength !== null && Number(contentLength) > MAX_PREVIEW_BYTES) {
    throw new Error('office-preview-too-large');
  }

  if (!response.body) {
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > MAX_PREVIEW_BYTES) {
      throw new Error('office-preview-too-large');
    }
    return bytes;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_PREVIEW_BYTES) {
      await reader.cancel();
      throw new Error('office-preview-too-large');
    }
    chunks.push(value);
  }

  const result = new ArrayBuffer(totalBytes);
  const output = new Uint8Array(result);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export function OfficePreview({ url, format }: OfficePreviewProps) {
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState(false);
  const [passwordPrompt, setPasswordPrompt] = useState(false);
  const [passwordIncorrect, setPasswordIncorrect] = useState(false);
  const [passwordDraft, setPasswordDraft] = useState('');
  const [password, setPassword] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [fetchAttempt, setFetchAttempt] = useState(0);

  const handleViewerWarning = useCallback(() => setWarning(true), []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    void (async () => {
      try {
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Office preview request failed (${response.status}).`);

        const contentType = response.headers.get('content-type') ?? '';
        if (fileFormatFromContentType(contentType) !== format) {
          throw new Error('office-preview-invalid-package');
        }

        const fileBytes = await readBoundedResponse(response);
        if (
          !isValidOfficePreviewPackage(
            format,
            contentType,
            new Uint8Array(fileBytes),
          )
        ) {
          throw new Error('office-preview-invalid-package');
        }
        if (active) setBytes(fileBytes);
      } catch (loadError) {
        if (!active || controller.signal.aborted) return;
        console.error('Office preview loading failed.', loadError);
        setError(userFacingError(loadError));
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [url, format, fetchAttempt]);

  const handleViewerError = useCallback((viewerError: unknown) => {
    console.error('Office document rendering failed.', viewerError);
    if (isPasswordError(viewerError)) {
      setPasswordIncorrect(getErrorCode(viewerError) === 'invalid-password');
      setPasswordPrompt(true);
      return;
    }
    setError(userFacingError(viewerError));
  }, []);

  const handleRetryPassword = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPassword(passwordDraft);
    setPasswordPrompt(false);
    setPasswordIncorrect(false);
    setWarning(false);
    setError(null);
    setAttempt((value) => value + 1);
  };

  const handleRetryFetch = () => {
    setBytes(null);
    setError(null);
    setWarning(false);
    setPasswordPrompt(false);
    setFetchAttempt((value) => value + 1);
  };

  const documentProps: OfficeDocumentProps | null = bytes
    ? {
        bytes,
        format,
        password,
        onError: handleViewerError,
        onWarning: handleViewerWarning,
      }
    : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {error ? (
        <div
          className="flex h-full min-h-48 flex-col items-center justify-center gap-4 rounded-xl border border-[#F97316]/60 bg-[#F97316]/10 p-6 text-center"
          role="alert"
        >
          <p className="text-sm font-semibold text-[#F97316]">{error}</p>
          <button
            type="button"
            onClick={handleRetryFetch}
            className="rounded-lg bg-[var(--bg-surface)] px-4 py-2 font-mono text-xs font-bold text-[var(--text-main)]"
          >
            Try again
          </button>
        </div>
      ) : passwordPrompt ? (
        <form
          onSubmit={handleRetryPassword}
          className="m-auto flex w-full max-w-sm flex-col gap-3 rounded-xl border border-[var(--border-main)] bg-[var(--bg-surface)] p-5"
        >
          <h3 className="font-bold text-[var(--text-main)]">Password required</h3>
          <p className="text-sm text-[var(--text-sub)]">
            {passwordIncorrect
              ? 'That password did not work. Try again.'
              : 'Enter the document password to continue.'}
          </p>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-sub)]">
            Document password
            <input
              autoComplete="off"
              autoFocus
              type="password"
              value={passwordDraft}
              onChange={(event) => setPasswordDraft(event.target.value)}
              className="rounded-lg border border-[var(--border-main)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-main)]"
            />
          </label>
          <button
            type="submit"
            disabled={!passwordDraft}
            className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 font-mono text-xs font-bold text-[var(--accent-primary-text)] disabled:opacity-50"
          >
            Unlock document
          </button>
        </form>
      ) : documentProps ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {warning && (
            <p
              className="mb-2 rounded-lg border border-[#FACC15]/50 bg-[#FACC15]/10 px-3 py-2 text-xs text-[var(--text-main)]"
              role="status"
            >
              Some document content could not be displayed.
            </p>
          )}
          {format === 'docx' || format === 'odt' ? (
            <OfficeDocxPreview key={`${format}-${attempt}`} {...documentProps} />
          ) : format === 'pptx' || format === 'odp' ? (
            <OfficePptxPreview key={`${format}-${attempt}`} {...documentProps} />
          ) : (
            <OfficeXlsxPreview key={`${format}-${attempt}`} {...documentProps} />
          )}
        </div>
      ) : (
        <div
          className="flex h-full min-h-48 items-center justify-center text-sm text-[var(--text-sub)]"
          role="status"
        >
          Loading document…
        </div>
      )}
    </div>
  );
}

export type { OfficeDocumentProps };
