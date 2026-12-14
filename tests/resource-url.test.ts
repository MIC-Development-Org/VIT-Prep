import assert from 'node:assert/strict';
import test from 'node:test';
import { isResourceId, resourceDownloadPath } from '../src/lib/resource-url';

const resourceId = '9d4c0af0-2222-4222-8222-123456789abc';

test('resource delivery URLs contain only canonical application UUIDs', () => {
  assert.equal(isResourceId(resourceId), true);
  assert.equal(
    resourceDownloadPath(resourceId.toUpperCase()),
    `/api/upload/download/${resourceId}`,
  );
});

test('Dropbox resource files use the common resource delivery route', () => {
  assert.equal(
    resourceDownloadPath(resourceId, 'PV', 'mongodb-dropbox'),
    `/api/resources/${resourceId}/file?operation=PV`,
  );
});

test('non-UUID ids and storage keys cannot be used as delivery URLs', () => {
  assert.equal(isResourceId('res-mic-1'), false);
  assert.equal(isResourceId('uploads/owner/private.pdf'), false);
  assert.throws(() => resourceDownloadPath('uploads/owner/private.pdf'));
});
