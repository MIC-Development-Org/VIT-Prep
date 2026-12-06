import assert from 'node:assert/strict';
import test from 'node:test';
import { getTableColumns, getTableName } from 'drizzle-orm';
import { authSessionsTable } from '../src/db/auth-adapter-tables';
import * as schema from '../src/db/schema';

test('upload_records is the single canonical storage metadata table', () => {
  assert.equal(getTableName(schema.uploadRecords), 'upload_records');
  assert.equal(getTableColumns(schema.uploadRecords).objectKey.name, 'object_key');
  assert.equal(getTableColumns(schema.uploadRecords).uploaderId.name, 'uploader_id');
  assert.equal('resourceFiles' in schema, false);
});

test('canonical users retain OAuth, profile, reputation, and upload relations', () => {
  assert.equal(getTableName(schema.users), 'users');
  assert.equal(getTableName(schema.accounts), 'accounts');
  assert.equal(getTableName(schema.sessions), 'sessions');
  assert.equal(getTableName(schema.verificationTokens), 'verification_tokens');
  assert.equal(getTableName(schema.reputationLogs), 'reputation_logs');
  assert.equal(getTableColumns(schema.users).regNo.name, 'reg_no');
  assert.equal(getTableColumns(schema.users).department.name, 'department');
});

test('Auth.js sessions project the canonical sessions table', () => {
  assert.equal(getTableName(authSessionsTable), 'sessions');
  assert.equal(
    getTableColumns(authSessionsTable).sessionToken.name,
    'session_token',
  );
  assert.equal(
    getTableColumns(schema.sessions).sessionToken.name,
    'session_token',
  );
});
