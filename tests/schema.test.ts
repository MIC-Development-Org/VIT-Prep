import assert from 'node:assert/strict';
import test from 'node:test';
import * as schema from '../src/db/schema';

test('Auth.js and application profiles use the canonical plural collections', () => {
  assert.equal(schema.COLLECTIONS.users, 'users');
  assert.equal(schema.COLLECTIONS.accounts, 'accounts');
  assert.equal(schema.COLLECTIONS.sessions, 'sessions');
  assert.equal(
    schema.COLLECTIONS.verificationTokens,
    'verification_tokens',
  );
  assert.equal(schema.COLLECTIONS.reputationLogs, 'reputation_logs');
  assert.equal('user' in schema.COLLECTIONS, false);
  assert.equal('account' in schema.COLLECTIONS, false);
  assert.equal('session' in schema.COLLECTIONS, false);
  assert.equal('verificationToken' in schema.COLLECTIONS, false);
});

test('resource_files remains canonical storage metadata', () => {
  assert.equal(schema.COLLECTIONS.resourceFiles, 'resource_files');
  assert.equal(schema.COLLECTIONS.resourceFileVersions, 'resource_file_versions');
  assert.equal('uploadRecords' in schema, false);
  assert.equal('uploadRecords' in schema.COLLECTIONS, false);
});

test('resource_catalog and moderation collections use canonical names', () => {
  assert.equal(schema.COLLECTIONS.resourceCatalog, 'resource_catalog');
  assert.equal(
    schema.COLLECTIONS.resourceReviewAssignments,
    'resource_review_assignments',
  );
  assert.equal(
    schema.COLLECTIONS.resourceReviewEvents,
    'resource_review_events',
  );
  assert.equal(schema.COLLECTIONS.resourceReports, 'resource_reports');
});
