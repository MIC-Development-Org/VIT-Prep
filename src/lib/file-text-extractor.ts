const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);
const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PPTX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const MAX_PDF_TEXT_PAGES = 2;
const MAX_PPTX_SLIDES = 5;
const MIN_EMBEDDED_PDF_TEXT_LENGTH = 20;

function getFileExtension(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() ?? '';
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Text extraction aborted', 'AbortError');
  }
}

async function runOcr(
  source: File | HTMLCanvasElement,
  signal?: AbortSignal,
): Promise<string> {
  throwIfAborted(signal);
  const { createWorker } = await import('tesseract.js');
  throwIfAborted(signal);

  const worker = await createWorker('eng');
  try {
    throwIfAborted(signal);
    const { data } = await worker.recognize(source);
    return data.text?.trim() ?? '';
  } finally {
    await worker.terminate();
  }
}

async function extractTextFromPdf(
  file: File,
  signal?: AbortSignal,
): Promise<string> {
  throwIfAborted(signal);
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();

  const data = new Uint8Array(await file.arrayBuffer());
  throwIfAborted(signal);

  const loadingTask = pdfjs.getDocument({ data });
  const pdf = await loadingTask.promise;

  try {
    const pagesToRead = Math.min(pdf.numPages, MAX_PDF_TEXT_PAGES);
    const pageTexts: string[] = [];

    for (let pageNum = 1; pageNum <= pagesToRead; pageNum += 1) {
      throwIfAborted(signal);
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const text = textContent.items
        .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
        .join(' ')
        .trim();
      if (text) {
        pageTexts.push(text);
      }
    }

    const embeddedText = pageTexts.join('\n').trim();
    if (embeddedText.length >= MIN_EMBEDDED_PDF_TEXT_LENGTH || pdf.numPages === 0) {
      return embeddedText;
    }

    // Scanned PDF fallback: render page 1 to an offscreen canvas and run OCR.
    throwIfAborted(signal);
    const firstPage = await pdf.getPage(1);
    const viewport = firstPage.getViewport({ scale: 2 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);

    try {
      await firstPage.render({ canvas, viewport }).promise;
      const ocrText = await runOcr(canvas, signal);
      return [embeddedText, ocrText].filter(Boolean).join('\n').trim();
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    await loadingTask.destroy();
  }
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    );
}

function extractXmlTextRuns(
  xml: string,
  textTag: string,
  paragraphTag: string,
): string {
  const pattern = new RegExp(
    `</${paragraphTag}>|<${textTag}(?:\\s[^>]*)?>([\\s\\S]*?)</${textTag}>`,
    'g',
  );
  const chunks: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(xml)) !== null) {
    if (match[1] !== undefined) {
      const decoded = decodeXmlEntities(match[1]);
      if (decoded) {
        chunks.push(decoded);
      }
    } else {
      chunks.push('\n');
    }
  }

  return chunks
    .join(' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function getSlideNumber(entryName: string): number {
  const match = /^ppt\/slides\/slide(\d+)\.xml$/i.exec(entryName);
  return match ? Number.parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
}

/**
 * Extracts text from a `.docx` archive's XML parts (`word/document.xml` and headers).
 */
export async function extractTextFromDocxBytes(
  data: Uint8Array,
): Promise<string> {
  const { unzipSync, strFromU8 } = await import('fflate');
  const entries = unzipSync(data, {
    filter: (file) =>
      file.name === 'word/document.xml' ||
      /^word\/header\d*\.xml$/i.test(file.name),
  });

  const orderedNames = Object.keys(entries).sort((a, b) => {
    if (a === 'word/document.xml') return 1;
    if (b === 'word/document.xml') return -1;
    return a.localeCompare(b);
  });

  return orderedNames
    .map((name) =>
      extractXmlTextRuns(strFromU8(entries[name]), 'w:t', 'w:p'),
    )
    .filter(Boolean)
    .join('\n')
    .trim();
}

/**
 * Extracts text from the first slides of a `.pptx` archive (`ppt/slides/slide*.xml`).
 */
export async function extractTextFromPptxBytes(
  data: Uint8Array,
): Promise<string> {
  const { unzipSync, strFromU8 } = await import('fflate');
  const entries = unzipSync(data, {
    filter: (file) => {
      const slideNum = getSlideNumber(file.name);
      return slideNum >= 1 && slideNum <= MAX_PPTX_SLIDES;
    },
  });

  const orderedNames = Object.keys(entries).sort(
    (a, b) => getSlideNumber(a) - getSlideNumber(b),
  );

  return orderedNames
    .map((name) =>
      extractXmlTextRuns(strFromU8(entries[name]), 'a:t', 'a:p'),
    )
    .filter(Boolean)
    .join('\n')
    .trim();
}

/**
 * Extracts text from a PDF, image, DOCX, or PPTX file in the browser for subject detection.
 * Returns an empty string for unsupported formats (such as legacy binary `.doc` or `.ppt`).
 */
export async function extractTextFromFile(
  file: File,
  options?: { signal?: AbortSignal },
): Promise<string> {
  if (typeof window === 'undefined') {
    return '';
  }

  const ext = getFileExtension(file.name);
  const signal = options?.signal;

  if (ext === 'pdf' || file.type === 'application/pdf') {
    return extractTextFromPdf(file, signal);
  }

  if (IMAGE_EXTENSIONS.has(ext) || file.type.startsWith('image/')) {
    return runOcr(file, signal);
  }

  if (ext === 'docx' || file.type === DOCX_MIME_TYPE) {
    throwIfAborted(signal);
    const bytes = new Uint8Array(await file.arrayBuffer());
    throwIfAborted(signal);
    return extractTextFromDocxBytes(bytes);
  }

  if (ext === 'pptx' || file.type === PPTX_MIME_TYPE) {
    throwIfAborted(signal);
    const bytes = new Uint8Array(await file.arrayBuffer());
    throwIfAborted(signal);
    return extractTextFromPptxBytes(bytes);
  }

  return '';
}
