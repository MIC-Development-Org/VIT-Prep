'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

type PdfDocument = import('pdfjs-dist').PDFDocumentProxy;
type PdfPage = import('pdfjs-dist').PDFPageProxy;
type SearchMatch = { pageNumber: number };
type FitMode = 'manual' | 'width' | 'page';
type LinkAnnotation = {
  subtype?: string;
  rect?: number[];
  url?: string;
  dest?: string | unknown[];
  title?: string;
};

interface PdfJsViewerProps {
  url: string;
  className?: string;
  fullscreenTargetRef?: React.RefObject<HTMLElement | null>;
  showFullscreen?: boolean;
}

function getPdfErrorMessage(error: unknown): string {
  const message =
    error instanceof Error ? error.message : 'The PDF could not be loaded.';
  if (/\b401\b|\b403\b|\b404\b|permission|unauthori[sz]ed/i.test(message)) {
    return 'This resource is unavailable or you do not have permission to preview it.';
  }
  if (/invalid pdf|malformed|file is empty/i.test(message)) {
    return 'This file is not a valid PDF.';
  }
  return 'The PDF could not be loaded. Please try again later.';
}

function highlightText(container: HTMLElement, query: string) {
  container.querySelectorAll('mark[data-pdf-search]').forEach((mark) => {
    mark.replaceWith(document.createTextNode(mark.textContent ?? ''));
  });
  container.normalize();
  if (!query) return;

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) {
    if (walker.currentNode.textContent?.toLowerCase().includes(query)) {
      textNodes.push(walker.currentNode as Text);
    }
  }
  for (const node of textNodes) {
    const text = node.textContent ?? '';
    const fragment = document.createDocumentFragment();
    let offset = 0;
    let matchIndex = text.toLowerCase().indexOf(query, offset);
    while (matchIndex !== -1) {
      fragment.append(document.createTextNode(text.slice(offset, matchIndex)));
      const mark = document.createElement('mark');
      mark.dataset.pdfSearch = 'true';
      mark.textContent = text.slice(matchIndex, matchIndex + query.length);
      fragment.append(mark);
      offset = matchIndex + query.length;
      matchIndex = text.toLowerCase().indexOf(query, offset);
    }
    fragment.append(document.createTextNode(text.slice(offset)));
    node.replaceWith(fragment);
  }
}

const PdfPageCanvas = React.memo(function PdfPageCanvas({
  pdf,
  pageNumber,
  scale,
  scrollRoot,
  searchTerm,
  onVisible,
  onNavigatePage,
  isPdfCurrent,
}: {
  pdf: PdfDocument;
  pageNumber: number;
  scale: number;
  scrollRoot: HTMLElement | null;
  searchTerm: string;
  onVisible: (pageNumber: number) => void;
  onNavigatePage: (pageNumber: number) => void;
  isPdfCurrent: (pdf: PdfDocument) => boolean;
}) {
  const pageRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const annotationLayerRef = useRef<HTMLDivElement>(null);
  const searchTermRef = useRef(searchTerm);
  const [visible, setVisible] = useState(pageNumber === 1);
  const [pageSize, setPageSize] = useState({ width: 612, height: 792 });
  const [renderError, setRenderError] = useState(false);

  useEffect(() => {
    const element = pageRef.current;
    if (!element || !scrollRoot || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          onVisible(pageNumber);
        }
      },
      { root: scrollRoot, rootMargin: '600px 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [onVisible, pageNumber, scrollRoot]);

  useEffect(() => {
    const canvasElement = canvasRef.current;
    const textLayerElement = textLayerRef.current;
    const annotationLayerElement = annotationLayerRef.current;
    if (
      !visible ||
      !isPdfCurrent(pdf) ||
      !canvasElement ||
      !textLayerElement ||
      !annotationLayerElement
    ) {
      return;
    }
    let active = true;
    let renderTask: import('pdfjs-dist').RenderTask | null = null;
    let textLayer: InstanceType<typeof import('pdfjs-dist').TextLayer> | null =
      null;

    const renderPage = async () => {
      try {
        const page: PdfPage = await pdf.getPage(pageNumber);
        if (!active || !isPdfCurrent(pdf)) return;
        setRenderError(false);
        const viewport = page.getViewport({ scale });
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);
        setPageSize({ width: viewport.width, height: viewport.height });
        canvasElement.width = Math.ceil(viewport.width * outputScale);
        canvasElement.height = Math.ceil(viewport.height * outputScale);
        canvasElement.style.width = `${viewport.width}px`;
        canvasElement.style.height = `${viewport.height}px`;
        textLayerElement.replaceChildren();
        annotationLayerElement.replaceChildren();
        textLayerElement.style.width = `${viewport.width}px`;
        textLayerElement.style.height = `${viewport.height}px`;
        annotationLayerElement.style.width = `${viewport.width}px`;
        annotationLayerElement.style.height = `${viewport.height}px`;

        renderTask = page.render({
          canvas: canvasElement,
          viewport,
          transform:
            outputScale === 1
              ? undefined
              : [outputScale, 0, 0, outputScale, 0, 0],
        });
        const [textContent, annotations] = await Promise.all([
          page.getTextContent(),
          page.getAnnotations({ intent: 'display' }),
          renderTask.promise,
        ]).then(([content, links]) => [content, links] as const);
        if (!active || !isPdfCurrent(pdf)) return;

        const pdfjs = await import('pdfjs-dist');
        textLayer = new pdfjs.TextLayer({
          textContentSource: textContent,
          container: textLayerElement,
          viewport,
        });
        await textLayer.render();
        if (!active || !isPdfCurrent(pdf)) return;
        highlightText(
          textLayerElement,
          searchTermRef.current.trim().toLowerCase(),
        );

        for (const annotation of annotations as LinkAnnotation[]) {
          if (annotation.subtype !== 'Link' || !annotation.rect?.length) continue;
          const [x1, y1] = viewport.convertToViewportPoint(
            annotation.rect[0],
            annotation.rect[1],
          );
          const [x2, y2] = viewport.convertToViewportPoint(
            annotation.rect[2],
            annotation.rect[3],
          );
          const anchor = document.createElement('a');
          anchor.className = 'pdfjs-annotation-link';
          anchor.style.left = `${Math.min(x1, x2)}px`;
          anchor.style.top = `${Math.min(y1, y2)}px`;
          anchor.style.width = `${Math.abs(x2 - x1)}px`;
          anchor.style.height = `${Math.abs(y2 - y1)}px`;
          anchor.setAttribute('aria-label', annotation.title || 'PDF link');

          if (annotation.url) {
            anchor.href = annotation.url;
            anchor.target = '_blank';
            anchor.rel = 'noopener noreferrer';
          } else if (annotation.dest) {
            anchor.href = '#';
            anchor.addEventListener('click', (event) => {
              event.preventDefault();
              void (async () => {
                try {
                  if (!isPdfCurrent(pdf)) return;
                  const destination =
                    typeof annotation.dest === 'string'
                      ? await pdf.getDestination(annotation.dest)
                      : annotation.dest;
                  if (!isPdfCurrent(pdf) || !Array.isArray(destination)) return;
                  const pageRef = destination[0];
                  const destinationPage =
                    typeof pageRef === 'number'
                      ? pageRef + 1
                      : await pdf.getPageIndex(
                          pageRef as Parameters<typeof pdf.getPageIndex>[0],
                        ).then((index) => index + 1);
                  onNavigatePage(destinationPage);
                } catch (error) {
                  if (isPdfCurrent(pdf)) {
                    console.error('Unable to follow an internal PDF link.', error);
                  }
                }
              })();
            });
          } else {
            continue;
          }
          annotationLayerElement.append(anchor);
        }
      } catch (error) {
        if (
          active &&
          isPdfCurrent(pdf) &&
          !(error instanceof Error && error.name === 'RenderingCancelledException')
        ) {
          setRenderError(true);
          console.error(`PDF page ${pageNumber} could not be rendered.`, error);
        }
      }
    };

    void renderPage();
    return () => {
      active = false;
      renderTask?.cancel();
      textLayer?.cancel();
      canvasElement.width = 0;
      canvasElement.height = 0;
      textLayerElement.replaceChildren();
      annotationLayerElement.replaceChildren();
    };
  }, [isPdfCurrent, onNavigatePage, onVisible, pageNumber, pdf, scale, visible]);

  useEffect(() => {
    searchTermRef.current = searchTerm;
    if (textLayerRef.current) {
      highlightText(textLayerRef.current, searchTerm.trim().toLowerCase());
    }
  }, [searchTerm]);

  return (
    <article
      ref={pageRef}
      id={`pdf-page-${pageNumber}`}
      className="pdfjs-page"
      style={{ width: pageSize.width, minHeight: pageSize.height }}
      aria-label={`Page ${pageNumber}`}
    >
      <canvas key={scale} ref={canvasRef} className="block bg-white" />
      <div ref={textLayerRef} className="pdfjs-text-layer" />
      <div ref={annotationLayerRef} className="pdfjs-annotation-layer" />
      {renderError && (
        <div
          className="absolute inset-0 flex items-center justify-center bg-white/90 p-4 text-center text-sm text-[#F97316]"
          role="alert"
        >
          This page could not be rendered.
        </div>
      )}
      {!visible && (
        <div
          className="absolute inset-0 bg-white"
          style={{ width: pageSize.width, height: pageSize.height }}
          aria-hidden="true"
        />
      )}
    </article>
  );
});

export function PdfJsViewer({
  url,
  className = '',
  fullscreenTargetRef,
  showFullscreen = true,
}: PdfJsViewerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const pageNumberInputRef = useRef<HTMLInputElement>(null);
  const passwordUpdateRef = useRef<((password: string) => void) | null>(null);
  const [pdf, setPdf] = useState<PdfDocument | null>(null);
  const loadedPdfRef = useRef<PdfDocument | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [scale, setScale] = useState(1);
  const [fitMode, setFitMode] = useState<FitMode>('width');
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResult, setSearchResult] = useState<{
    query: string;
    matches: SearchMatch[];
  }>({ query: '', matches: [] });
  const [matchIndex, setMatchIndex] = useState(-1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [passwordPrompt, setPasswordPrompt] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isPdfCurrent = useCallback(
    (document: PdfDocument) => loadedPdfRef.current === document,
    [],
  );
  const matches =
    searchResult.query === searchTerm.trim().toLowerCase()
      ? searchResult.matches
      : [];

  const navigateToPage = useCallback(
    (page: number) => {
      if (!Number.isFinite(page) || pageCount < 1) return;
      const boundedPage = Math.max(1, Math.min(pageCount, Math.trunc(page)));
      setCurrentPage(boundedPage);
      setPageInput(String(boundedPage));
      document
        .getElementById(`pdf-page-${boundedPage}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [pageCount],
  );

  useEffect(() => {
    let active = true;
    let loadingTask: import('pdfjs-dist').PDFDocumentLoadingTask | null = null;
    loadedPdfRef.current = null;

    void import('pdfjs-dist')
      .then((pdfjs) => {
        if (!active) return;
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url,
        ).toString();
        loadingTask = pdfjs.getDocument({
          url,
          withCredentials: true,
        });
        loadingTask.onPassword = (
          updatePassword: (password: string) => void,
          reason: number,
        ) => {
          if (!active) return;
          passwordUpdateRef.current = updatePassword;
          setPasswordPrompt(true);
          setPasswordError(
            reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD,
          );
        };
        return loadingTask.promise.then((document) => {
          if (!active) return;
          loadedPdfRef.current = document;
          setPdf(document);
          setPageCount(document.numPages);
          setCurrentPage(1);
          setPageInput('1');
          setLoading(false);
          requestAnimationFrame(() => {
            if (!active || loadedPdfRef.current !== document) return;
            window.document
              .getElementById('pdf-page-1')
              ?.scrollIntoView({ block: 'start' });
          });
        });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoading(false);
        setPasswordPrompt(false);
        setLoadError(getPdfErrorMessage(error));
      });

    return () => {
      active = false;
      loadedPdfRef.current = null;
      passwordUpdateRef.current = null;
      if (loadingTask) void loadingTask.destroy();
    };
  }, [url]);

  useEffect(() => {
    if (!pdf || !searchTerm.trim()) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        const query = searchTerm.trim().toLowerCase();
        const found: SearchMatch[] = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (!active || !isPdfCurrent(pdf)) return;
          const page = await pdf.getPage(pageNumber);
          if (!active || !isPdfCurrent(pdf)) return;
          const content = await page.getTextContent();
          for (const item of content.items) {
            if (!('str' in item) || typeof item.str !== 'string') continue;
            const text = item.str.toLowerCase();
            let offset = 0;
            let position = text.indexOf(query, offset);
            while (position !== -1) {
              found.push({ pageNumber });
              offset = position + query.length;
              position = text.indexOf(query, offset);
            }
          }
        }
        if (active && isPdfCurrent(pdf)) {
          setSearchResult({ query, matches: found });
          setMatchIndex(found.length ? 0 : -1);
          if (found[0]) navigateToPage(found[0].pageNumber);
        }
      })().catch((error: unknown) => {
        if (active && isPdfCurrent(pdf)) {
          console.error('PDF text search failed.', error);
          setLoadError('Text search could not be completed.');
        }
      });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isPdfCurrent, navigateToPage, pdf, searchTerm]);

  const changeScale = (factor: number) => {
    setFitMode('manual');
    setScale((previous) => Math.max(0.35, Math.min(3, previous * factor)));
  };

  const fitDocument = useCallback(
    async (mode: Exclude<FitMode, 'manual'>) => {
      if (!pdf || !isPdfCurrent(pdf) || !scrollRef.current) return;
      try {
        const page = await pdf.getPage(currentPage);
        if (!isPdfCurrent(pdf) || !scrollRef.current) return;
        const base = page.getViewport({ scale: 1 });
        const availableWidth = Math.max(200, scrollRef.current.clientWidth - 40);
        const availableHeight = Math.max(200, scrollRef.current.clientHeight - 40);
        const widthScale = availableWidth / base.width;
        const nextScale =
          mode === 'width'
            ? widthScale
            : Math.min(widthScale, availableHeight / base.height);
        setFitMode(mode);
        setScale(Math.max(0.35, Math.min(3, nextScale)));
      } catch (error) {
        if (!isPdfCurrent(pdf)) return;
        console.error('Unable to fit PDF page to the viewer.', error);
        setLoadError('The PDF page could not be resized.');
      }
    },
    [currentPage, isPdfCurrent, pdf],
  );

  useEffect(() => {
    if (!pdf || fitMode === 'manual' || !scrollRef.current) return;
    const observer = new ResizeObserver(() => {
      void fitDocument(fitMode);
    });
    observer.observe(scrollRef.current);
    return () => observer.disconnect();
  }, [fitDocument, fitMode, pdf]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () =>
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        const target = fullscreenTargetRef?.current ?? rootRef.current;
        await target?.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (error) {
      console.error('PDF fullscreen toggle failed.', error);
    }
  };

  const moveMatch = (direction: -1 | 1) => {
    if (!matches.length) return;
    const nextIndex =
      (matchIndex + direction + matches.length) % matches.length;
    setMatchIndex(nextIndex);
    navigateToPage(matches[nextIndex].pageNumber);
  };

  const submitPage = () => {
    const page = Number(pageInput);
    if (!Number.isInteger(page) || page < 1 || page > pageCount) {
      setPageInput(String(currentPage));
      return;
    }
    navigateToPage(page);
  };

  const handleVisiblePage = useCallback((page: number) => {
    setCurrentPage(page);
    setPageInput(String(page));
  }, []);

  const submitPassword = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!password || !passwordUpdateRef.current) return;
    setPasswordPrompt(false);
    passwordUpdateRef.current(password);
    setPassword('');
  };

  return (
    <div
      ref={rootRef}
      className={`flex min-h-0 flex-col overflow-hidden rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-surface)] text-[var(--text-main)] ${className}`}
    >
      <div className="flex flex-wrap items-center gap-2 border-b-2 border-[var(--border-main)] bg-[var(--bg-elevated)] p-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => navigateToPage(currentPage - 1)}
            disabled={!pdf || currentPage <= 1}
            className="mic-btn-tactile rounded-md bg-[var(--bg-surface)] px-2 py-1 text-xs disabled:opacity-50"
            aria-label="Previous page"
          >
            Prev
          </button>
          <label className="flex items-center gap-1 font-mono text-xs">
            <input
              ref={pageNumberInputRef}
              type="number"
              min={1}
              max={pageCount || undefined}
              value={pageInput}
              onChange={(event) => setPageInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitPage();
              }}
              onBlur={submitPage}
              disabled={!pdf}
              className="w-14 rounded border border-[var(--border-main)] bg-[var(--bg-surface)] px-1.5 py-1 text-center"
              aria-label="Page number"
            />
            <span>/ {pageCount || '–'}</span>
          </label>
          <button
            type="button"
            onClick={() => navigateToPage(currentPage + 1)}
            disabled={!pdf || currentPage >= pageCount}
            className="mic-btn-tactile rounded-md bg-[var(--bg-surface)] px-2 py-1 text-xs disabled:opacity-50"
            aria-label="Next page"
          >
            Next
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => changeScale(0.85)}
            disabled={!pdf}
            className="mic-btn-tactile rounded-md bg-[var(--bg-surface)] px-2 py-1 text-sm"
            aria-label="Zoom out"
          >
            −
          </button>
          <span className="min-w-12 text-center font-mono text-xs">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => changeScale(1.15)}
            disabled={!pdf}
            className="mic-btn-tactile rounded-md bg-[var(--bg-surface)] px-2 py-1 text-sm"
            aria-label="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => void fitDocument('width')}
            disabled={!pdf}
            className={`mic-btn-tactile rounded-md px-2 py-1 text-[11px] ${fitMode === 'width' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]' : 'bg-[var(--bg-surface)]'}`}
          >
            Fit width
          </button>
          <button
            type="button"
            onClick={() => void fitDocument('page')}
            disabled={!pdf}
            className={`mic-btn-tactile rounded-md px-2 py-1 text-[11px] ${fitMode === 'page' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]' : 'bg-[var(--bg-surface)]'}`}
          >
            Fit page
          </button>
        </div>
        <div className="ml-auto flex min-w-48 flex-1 items-center gap-1 sm:flex-none">
          <input
            type="search"
            value={searchTerm}
            onChange={(event) => {
              setSearchTerm(event.target.value);
              setMatchIndex(0);
            }}
            placeholder="Search PDF text"
            disabled={!pdf}
            className="min-w-0 flex-1 rounded border border-[var(--border-main)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-main)] placeholder:text-[var(--text-sub)]"
            aria-label="Search PDF text"
          />
          <button
            type="button"
            onClick={() => moveMatch(-1)}
            disabled={!matches.length}
            className="mic-btn-tactile rounded-md bg-[var(--bg-surface)] px-2 py-1 text-xs"
            aria-label="Previous search match"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => moveMatch(1)}
            disabled={!matches.length}
            className="mic-btn-tactile rounded-md bg-[var(--bg-surface)] px-2 py-1 text-xs"
            aria-label="Next search match"
          >
            ↓
          </button>
          <span className="min-w-12 text-right font-mono text-[10px] text-[var(--text-sub)]" aria-live="polite">
            {matches.length
              ? `${matchIndex + 1} / ${matches.length}`
              : searchTerm.trim()
                ? '0 matches'
                : ''}
          </span>
        </div>
        {showFullscreen && (
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="mic-btn-tactile rounded-md bg-[var(--bg-surface)] px-2 py-1 text-xs"
          >
            {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          </button>
        )}
      </div>

      <div
        ref={(element) => {
          scrollRef.current = element;
          setScrollRoot(element);
        }}
        className="relative min-h-0 flex-1 overflow-auto overscroll-contain bg-[var(--bg-elevated)] p-4"
        aria-label="PDF pages"
      >
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-[var(--bg-elevated)] font-mono text-sm text-[var(--text-sub)]">
            Loading PDF…
          </div>
        )}
        {passwordPrompt && (
          <form
            onSubmit={submitPassword}
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[var(--bg-elevated)] p-6"
          >
            <p className="text-sm font-bold">This PDF is password protected.</p>
            <input
              type="password"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="rounded border border-[var(--border-main)] bg-[var(--bg-surface)] px-3 py-2"
              aria-label="PDF password"
            />
            {passwordError && (
              <p className="text-sm text-[#F97316]" role="alert">
                Incorrect password. Try again.
              </p>
            )}
            <button
              type="submit"
              className="mic-btn-tactile rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-bold text-[var(--accent-primary-text)]"
            >
              Open PDF
            </button>
          </form>
        )}
        {loadError && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center p-6 text-center text-sm font-semibold text-[#F97316]"
            role="alert"
          >
            {loadError}
          </div>
        )}
        {pdf &&
          Array.from({ length: pageCount }, (_, index) => (
            <PdfPageCanvas
              key={`${url}-${index + 1}`}
              pdf={pdf}
              pageNumber={index + 1}
              scale={scale}
              scrollRoot={scrollRoot}
              searchTerm={searchTerm}
              onVisible={handleVisiblePage}
              onNavigatePage={navigateToPage}
              isPdfCurrent={isPdfCurrent}
            />
          ))}
      </div>
    </div>
  );
}
