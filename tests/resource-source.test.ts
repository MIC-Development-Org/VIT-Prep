import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_RESOURCES } from '../src/data/mockData';
import { filterResourcesBySource } from '../src/lib/resource-source';

test('restored mock papers are marked as non-deliverable demo entries', () => {
  assert.ok(INITIAL_RESOURCES.length > 0);
  assert.ok(
    INITIAL_RESOURCES.every(
      (resource) =>
        resource.source === 'mock' &&
        resource.status === 'APR' &&
        resource.canPreview === false &&
        resource.canDownload === false,
    ),
  );
});

test('source filters separate S3 resources from restored demo resources', () => {
  const resources = [
    { id: 'demo-1', source: 'mock' as const },
    { id: 'stored-1', source: 's3' as const },
    { id: 'stored-2', source: 's3' as const },
  ];

  assert.deepEqual(
    filterResourcesBySource(resources, 's3').map(({ id }) => id),
    ['stored-1', 'stored-2'],
  );
  assert.deepEqual(
    filterResourcesBySource(resources, 'mock').map(({ id }) => id),
    ['demo-1'],
  );
  assert.equal(filterResourcesBySource(resources, 'all').length, 3);
});

test('operational source filters preserve legacy compatibility', () => {
  const resources = [
    { id: 'legacy-s3', source: 's3' as const },
    { id: 'legacy-canonical', source: 'postgres-b2' as const },
    { id: 'mongo-b2', source: 'mongodb-b2' as const },
    { id: 'secondary', source: 'mongodb-dropbox' as const },
    { id: 'demo', source: 'mock' as const },
  ];

  assert.deepEqual(
    filterResourcesBySource(resources, 'mongodb-b2').map(({ id }) => id),
    ['legacy-s3', 'legacy-canonical', 'mongo-b2'],
  );
  assert.deepEqual(
    filterResourcesBySource(resources, 'mongodb-dropbox').map(({ id }) => id),
    ['secondary'],
  );
  assert.equal(filterResourcesBySource(resources, 'all').length, 5);
});
