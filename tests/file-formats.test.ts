import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fileFormatFromContentType,
  hasZipFileSignature,
  isOfficePreviewFormat,
  isValidOfficePreviewPackage,
  OFFICE_PREVIEW_MIME_TYPES,
} from '../src/lib/file-formats';

test('Office preview MIME types map to the six supported formats', () => {
  for (const [format, contentType] of Object.entries(
    OFFICE_PREVIEW_MIME_TYPES,
  )) {
    assert.equal(fileFormatFromContentType(contentType), format);
    assert.equal(isOfficePreviewFormat(format), true);
  }
  for (const unsupported of ['doc', 'ppt', 'xls', 'pdf', 'image']) {
    assert.equal(isOfficePreviewFormat(unsupported), false);
  }
});

test('preview package validation requires matching format, MIME, and ZIP signature', () => {
  const zipHeader = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
  const docxMime = OFFICE_PREVIEW_MIME_TYPES.docx;

  assert.equal(isValidOfficePreviewPackage('docx', docxMime, zipHeader), true);
  assert.equal(isValidOfficePreviewPackage('docx', 'application/pdf', zipHeader), false);
  assert.equal(
    isValidOfficePreviewPackage('docx', docxMime, new Uint8Array([0x25, 0x50, 0x44, 0x46])),
    false,
  );
  assert.equal(isValidOfficePreviewPackage('doc', docxMime, zipHeader), false);
  assert.equal(hasZipFileSignature(new Uint8Array([0x50, 0x4b, 0x03, 0x08])), false);
});
