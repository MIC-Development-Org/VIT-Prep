import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canPerformResourceOperation,
  canTransitionResource,
  type RequesterIdentity,
  type UploadAccessResource,
} from '../src/lib/resource-access';

const guest: RequesterIdentity = { kind: 'guest', id: 'guest:valid' };
const owner: RequesterIdentity = {
  kind: 'user',
  id: 'owner',
  role: 'contributor',
};
const reviewer: RequesterIdentity = {
  kind: 'user',
  id: 'reviewer',
  role: 'moderator',
};
const adminOwner: RequesterIdentity = {
  kind: 'user',
  id: 'owner',
  role: 'admin',
};

function resource(
  status: UploadAccessResource['status'],
  visibility: UploadAccessResource['visibility'],
): UploadAccessResource {
  return {
    id: '9d4c0af0-2222-4222-8222-123456789abc',
    uploaderId: 'owner',
    status,
    visibility,
    deletedAt: null,
  };
}

test('only authenticated visitors can report published resources', () => {
  const published = resource('APR', 'PUB');
  const unpublished = resource('DFT', 'UNP');

  assert.equal(canPerformResourceOperation(published, guest, 'RP'), true);
  assert.equal(canPerformResourceOperation(published, owner, 'RP'), true);
  assert.equal(canPerformResourceOperation(unpublished, guest, 'RP'), false);
  assert.equal(
    canPerformResourceOperation(
      { ...published, status: 'DEL', deletedAt: new Date() },
      guest,
      'RP',
    ),
    false,
  );
});

test('only a current reviewer or a non-owner admin can decide a pending resource', () => {
  const pending = resource('PND', 'UNP');

  assert.equal(
    canTransitionResource(pending, owner, 'APR', {
      hasActiveAssignment: true,
    }),
    false,
  );
  assert.equal(
    canTransitionResource(pending, adminOwner, 'APR', {
      activeReviewer: true,
      hasActiveAssignment: true,
    }),
    false,
  );
  assert.equal(
    canTransitionResource(pending, reviewer, 'APR', {
      hasActiveAssignment: true,
    }),
    false,
  );
  assert.equal(
    canTransitionResource(pending, reviewer, 'APR', {
      activeReviewer: true,
      hasActiveAssignment: true,
    }),
    true,
  );
});

test('only moderators can flag published resources for changes', () => {
  const published = resource('APR', 'PUB');

  assert.equal(canTransitionResource(published, owner, 'CHG'), false);
  assert.equal(canTransitionResource(published, reviewer, 'CHG'), true);
});

test('moderator withdrawal approval requires a current owner request', () => {
  const pending = resource('PND', 'UNP');

  assert.equal(canTransitionResource(pending, owner, 'WDR'), true);
  assert.equal(
    canTransitionResource(pending, owner, 'WDR', {
      hasActiveAssignment: true,
    }),
    false,
  );
  assert.equal(canTransitionResource(pending, reviewer, 'WDR'), false);
  assert.equal(
    canTransitionResource(pending, reviewer, 'WDR', {
      hasWithdrawalRequest: true,
    }),
    true,
  );
});
