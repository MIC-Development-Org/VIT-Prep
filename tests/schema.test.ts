import assert from 'node:assert/strict';
import test from 'node:test';
import { getTableColumns, getTableName } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import * as schema from '../src/db/schema';

test('Auth.js and application profiles use the canonical plural tables', () => {
  assert.equal(getTableName(schema.users), 'users');
  assert.equal(getTableName(schema.accounts), 'accounts');
  assert.equal(getTableName(schema.sessions), 'sessions');
  assert.equal(getTableName(schema.verificationTokens), 'verification_tokens');
  assert.equal(getTableName(schema.reputationLogs), 'reputation_logs');
  assert.equal(getTableColumns(schema.users).id.getSQLType(), 'varchar(80)');
  assert.equal(getTableColumns(schema.users).role.getSQLType(), 'user_role');
  assert.equal(getTableColumns(schema.users).emailVerified.name, 'email_verified');
  assert.equal(getTableColumns(schema.users).isVerified.name, 'is_verified');
  assert.equal(getTableColumns(schema.users).regNo.name, 'reg_no');
  assert.equal(getTableColumns(schema.users).department.name, 'department');
  assert.equal(getTableColumns(schema.users).reputation.name, 'reputation');
  assert.equal(getTableColumns(schema.users).disabled.name, 'disabled');
  assert.equal('user' in schema, false);
  assert.equal('account' in schema, false);
  assert.equal('session' in schema, false);
  assert.equal('verificationToken' in schema, false);
  assert.equal(
    getTableColumns(schema.sessions).sessionToken.name,
    'session_token',
  );
  assert.equal(
    getTableColumns(schema.accounts).userId.getSQLType(),
    getTableColumns(schema.users).id.getSQLType(),
  );
  assert.equal(
    getTableColumns(schema.resourceFiles).uploaderId.name,
    'uploader_id',
  );
  assert.equal(
    getTableColumns(schema.resourceFiles).uploaderId.getSQLType(),
    getTableColumns(schema.users).id.getSQLType(),
  );
});

test('resource_files remains canonical storage metadata', () => {
  assert.equal(getTableName(schema.resourceFiles), 'resource_files');
  assert.equal(
    getTableColumns(schema.resourceFiles).objectKey.name,
    'object_key',
  );
  assert.equal(
    getTableColumns(schema.resourceFiles).contentLength.name,
    'content_length',
  );
  assert.equal('uploadRecords' in schema, false);
});

test('resource_catalog stores only academic metadata and references resource_files', () => {
  assert.equal(getTableName(schema.resourceCatalog), 'resource_catalog');
  assert.equal('objectKey' in schema.resourceCatalog, false);

  const [foreignKey] = getTableConfig(schema.resourceCatalog).foreignKeys;
  assert.ok(foreignKey);
  assert.equal(
    getTableName(foreignKey.reference().foreignTable),
    'resource_files',
  );
});

test('reports retain a canonical resource reference and a validated reporter identity', () => {
  assert.equal(getTableName(schema.resourceReports), 'resource_reports');
  assert.equal(
    getTableColumns(schema.resourceReports).resourceId.name,
    'resource_id',
  );
  assert.equal(
    getTableColumns(schema.resourceReports).reporterGuestId.name,
    'reporter_guest_id',
  );
  assert.equal(
    getTableColumns(schema.resourceReports).reporterUserId.name,
    'reporter_user_id',
  );
});
