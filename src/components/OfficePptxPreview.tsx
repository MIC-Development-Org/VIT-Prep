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

type Presentation = import('@silurus/ooxml/pptx').PptxPresentation;
type ScrollViewer = Omit<
  import('@silurus/ooxml/pptx').PptxScrollViewer,
  'load'
>;

interface SlideThumbnailProps {
  presentation: Presentation;
  slideIndex: number;
  active: boolean;
  onSelect: () => void;
  onError: (error: unknown) => void;
}

function SlideThumbnail({
  presentation,
  slideIndex,
  active,
  onSelect,
  onError,
}: SlideThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === 'undefined',
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '100px' },
    );
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !canvasRef.current) return;
    let activeRender = true;
    const canvas = canvasRef.current;
    void presentation
      .renderSlideToBitmap(slideIndex, { width: 160, dpr: 1 })
      .then((bitmap) => {
        if (!activeRender) {
          bitmap.close();
          return;
        }
        const bitmapContext = canvas.getContext('bitmaprenderer');
        if (bitmapContext) {
          bitmapContext.transferFromImageBitmap(bitmap);
          return;
        }
        const context = canvas.getContext('2d');
        if (!context) {
          bitmap.close();
          throw new Error('Slide thumbnail canvas is unavailable.');
        }
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
      })
      .catch((error: unknown) => {
        if (activeRender) onError(error);
      });
    return () => {
      activeRender = false;
    };
  }, [presentation, slideIndex, visible, onError]);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`Go to slide ${slideIndex + 1}`}
      aria-current={active ? 'true' : undefined}
      className={`shrink-0 rounded-lg border p-1.5 text-left ${
        active
          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10'
          : 'border-[var(--border-main)] bg-[var(--bg-elevated)]'
      }`}
    >
      <canvas
        ref={canvasRef}
        width={160}
        height={90}
        className="block h-[72px] w-[128px] rounded bg-white object-contain"
      />
      <span className="mt-1 block text-center font-mono text-[10px] text-[var(--text-sub)]">
        Slide {slideIndex + 1}
      </span>
    </button>
  );
}

export function OfficePptxPreview({
  bytes,
  format,
  password,
  onError,
  onWarning,
}: OfficeDocumentProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewerState, setViewerState] = useState<ScrollViewer | null>(null);
  const [presentationState, setPresentationState] =
    useState<Presentation | null>(null);
  const [currentSlide, setCurrentSlide] = useState(1);
  const [slideCount, setSlideCount] = useState(0);
  const [layoutComplete, setLayoutComplete] = useState(false);
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    let active = true;
    let viewer: ScrollViewer | null = null;
    let presentation: Presentation | null = null;

    void (async () => {
      try {
        const pptxModule = await import('@silurus/ooxml/pptx');
        if (!active || !containerRef.current) return;
        const options: import('@silurus/ooxml/pptx').LoadOptions = {
          mode: renderMode(),
          progressiveLayout: true,
          password: password || undefined,
        };
        if (format === 'odp') {
          const odpModule = await import('@silurus/ooxml-opendocument/odp');
          const odpSource = odpModule.createOdp();
          if (!odpSource.claim(new Uint8Array(bytes))) {
            throw new Error('office-preview-invalid-package');
          }
          options.odp = odpSource;
        }

        presentation = await pptxModule.PptxPresentation.load(bytes.slice(0), options);
        if (!active || !containerRef.current) {
          presentation.destroy();
          return;
        }
        setPresentationState(presentation);
        viewer = pptxModule.PptxScrollViewer.fromPresentation(
          containerRef.current,
          presentation,
          {
            enableHyperlinks: false,
            background: 'transparent',
            pageShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
            onVisibleSlideChange: (slideIndex, total, complete) => {
              if (!active) return;
              setCurrentSlide(slideIndex + 1);
              setSlideCount(total);
              setLayoutComplete(complete);
            },
            onScaleChange: (nextScale) => {
              if (active) setScale(nextScale);
            },
            onPartFailure: () => {
              if (active) onWarning();
            },
            onError: (viewerError) => {
              if (active) onError(viewerError);
            },
          },
        );
        setViewerState(viewer);
        setSlideCount(presentation.slideCount);
        setReady(true);
      } catch (error) {
        if (active) onError(error);
      }
    })();

    return () => {
      active = false;
      viewer?.destroy();
      presentation?.destroy();
    };
  }, [bytes, format, password, onError, onWarning]);

  const navigate = (slideIndex: number) => {
    const viewer = viewerState;
    if (!viewer || slideIndex < 0 || slideIndex >= slideCount) return;
    viewer.scrollToSlide(slideIndex, { behavior: 'smooth' });
  };

  const thumbnailCount = Math.min(slideCount, 12);
  const thumbnailStart = Math.max(
    0,
    Math.min(currentSlide - 1 - 5, slideCount - thumbnailCount),
  );
  const thumbnailIndexes = Array.from(
    { length: thumbnailCount },
    (_, index) => thumbnailStart + index,
  );
  const presentation = presentationState;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-main)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(currentSlide - 2)}
            disabled={!ready || currentSlide <= 1}
            className="rounded-md bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)] disabled:opacity-40"
            aria-label="Previous slide"
          >
            Previous
          </button>
          <span className="min-w-20 text-center font-mono text-xs text-[var(--text-sub)]">
            {currentSlide} / {slideCount || '…'}
          </span>
          <button
            type="button"
            onClick={() => navigate(currentSlide)}
            disabled={!ready || currentSlide >= slideCount}
            className="rounded-md bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)] disabled:opacity-40"
            aria-label="Next slide"
          >
            Next
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => viewerState?.zoomOut()}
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
            onClick={() => viewerState?.zoomIn()}
            disabled={!ready}
            className="rounded-md bg-[var(--bg-elevated)] px-2.5 py-1.5 text-sm font-bold text-[var(--text-main)] disabled:opacity-40"
            aria-label="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => viewerState?.fitWidth()}
            disabled={!ready}
            className="ml-1 rounded-md bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)] disabled:opacity-40"
          >
            Fit width
          </button>
          <button
            type="button"
            onClick={() => viewerState?.fitPage()}
            disabled={!ready}
            className="rounded-md bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)] disabled:opacity-40"
          >
            Fit page
          </button>
        </div>
      </div>

      <details className="rounded-lg border border-[var(--border-main)] bg-[var(--bg-surface)] px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-[var(--text-main)]">
          Slide overview
          {!layoutComplete && ' (loading)'}
        </summary>
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {presentation &&
            thumbnailIndexes.map((slideIndex) => (
              <SlideThumbnail
                key={slideIndex}
                presentation={presentation}
                slideIndex={slideIndex}
                active={currentSlide === slideIndex + 1}
                onSelect={() =>
                  viewerState?.scrollToSlide(slideIndex, { behavior: 'smooth' })
                }
                onError={onError}
              />
            ))}
        </div>
      </details>

      <div
        ref={containerRef}
        className="min-h-0 flex-1 overflow-auto rounded-xl bg-[var(--bg-elevated)]"
        aria-busy={!ready}
      >
        {!ready && (
          <p className="p-4 text-center text-sm text-[var(--text-sub)]" role="status">
            Preparing presentation…
          </p>
        )}
      </div>
    </div>
  );
}
