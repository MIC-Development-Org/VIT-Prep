import assert from 'node:assert/strict';
import test from 'node:test';
import { filterResourcesBySource } from '../src/lib/resource-source';

test('source filters keep legacy B2 resources separate from Dropbox resources', () => {
  const resources = [
    { id: 'legacy-s3', source: 's3' as const },
    { id: 'legacy-canonical', source: 'postgres-b2' as const },
    { id: 'mongo-b2', source: 'mongodb-b2' as const },
    { id: 'secondary', source: 'mongodb-dropbox' as const },
  ];

  assert.deepEqual(
    filterResourcesBySource(resources, 'mongodb-b2').map(({ id }) => id),
    ['legacy-s3', 'legacy-canonical', 'mongo-b2'],
  );
  assert.deepEqual(
    filterResourcesBySource(resources, 'mongodb-dropbox').map(({ id }) => id),
    ['secondary'],
  );
  assert.equal(filterResourcesBySource(resources, 'all').length, 4);
});
