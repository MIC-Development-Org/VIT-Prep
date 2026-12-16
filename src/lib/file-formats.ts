import type { FileFormat, OfficePreviewFormat } from '@/types';

export const OFFICE_PREVIEW_MIME_TYPES: Record<OfficePreviewFormat, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  odt: 'application/vnd.oasis.opendocument.text',
  odp: 'application/vnd.oasis.opendocument.presentation',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
};

const CONTENT_TYPE_FORMATS: Record<string, FileFormat> = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    'docx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    'pptx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/vnd.oasis.opendocument.presentation': 'odp',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/webp': 'image',
};

const OFFICE_PREVIEW_FORMATS = new Set<string>(
  Object.keys(OFFICE_PREVIEW_MIME_TYPES),
);

export function fileFormatFromContentType(
  contentType: string,
): FileFormat | null {
  const normalized = contentType.toLowerCase().split(';', 1)[0].trim();
  return CONTENT_TYPE_FORMATS[normalized] ?? null;
}

export function isOfficePreviewFormat(
  format: string,
): format is OfficePreviewFormat {
  return OFFICE_PREVIEW_FORMATS.has(format);
}

export function hasZipFileSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  return (
    (bytes[2] === 0x03 && bytes[3] === 0x04) ||
    (bytes[2] === 0x05 && bytes[3] === 0x06) ||
    (bytes[2] === 0x07 && bytes[3] === 0x08)
  );
}

export function isValidOfficePreviewPackage(
  format: string,
  contentType: string,
  bytes: Uint8Array,
): format is OfficePreviewFormat {
  return (
    isOfficePreviewFormat(format) &&
    fileFormatFromContentType(contentType) === format &&
    hasZipFileSignature(bytes)
  );
}
