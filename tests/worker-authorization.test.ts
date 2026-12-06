import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createWorkerAuthorizationHandler,
  type CurrentUser,
  type ResourceFile,
} from '../src/lib/worker-resource-authorization';

const serviceToken = 'test-worker-service-token-fixture-32-bytes';
const resourceId = '9d4c0af0-2222-4222-8222-123456789abc';
const owner: CurrentUser = {
  id: 'user-owner',
  role: 'contributor',
  disabled: false,
};
const publicApproved: ResourceFile = {
  id: resourceId,
  uploaderId: owner.id,
  objectKey: 'uploads/user-owner/12345678-1234-4234-8234-notes.pdf',
  contentType: 'application/pdf',
  contentLength: 100,
  status: 'APPROVED',
  visibility: 'PUBLIC',
  deletedAt: null,
};

function makeHandler({
  sessionUserId = null,
  resource = publicApproved,
  currentUser = owner,
  token = serviceToken,
  sessionError,
}: {
  sessionUserId?: string | null;
  resource?: ResourceFile | null;
  currentUser?: CurrentUser | null;
  token?: string | undefined;
  sessionError?: Error;
} = {}) {
  const calls = { userIds: [] as string[], resourceIds: [] as string[] };
  const handler = createWorkerAuthorizationHandler({
    serviceToken: token,
    getSessionUserId: async () => {
      if (sessionError) throw sessionError;
      return sessionUserId;
    },
    getUserById: async (id) => {
      calls.userIds.push(id);
      return currentUser;
    },
    getResourceById: async (id) => {
      calls.resourceIds.push(id);
      return resource;
    },
  });
  return { handler, calls };
}

function post(body: unknown, headers: HeadersInit = {}) {
  return new Request('https://app.test/api/internal/worker/authorize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceToken}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

const validPayload = {
  resourceId,
  operation: 'file-delivery',
  method: 'GET',
};

test('guest may access an approved public resource with minimal no-store metadata', async () => {
  const { handler, calls } = makeHandler();
  const response = await handler(post(validPayload));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(result, {
    authorized: true,
    resourceId,
    objectKey: publicApproved.objectKey,
    contentType: 'application/pdf',
    contentLength: 100,
    status: 'APPROVED',
    visibility: 'PUBLIC',
    cacheClassification: 'PUBLIC',
  });
  assert.deepEqual(calls.userIds, []);
  assert.deepEqual(calls.resourceIds, [resourceId]);
});

test('authenticated public access validates the session user against current database state', async () => {
  const { handler, calls } = makeHandler({ sessionUserId: owner.id });
  const response = await handler(post(validPayload));

  assert.equal(response.status, 200);
  assert.deepEqual(calls.userIds, [owner.id]);
});

test('private approved resources are owner-only and marked private', async () => {
  const privateFile = { ...publicApproved, visibility: 'PRIVATE' as const };
  const asOwner = makeHandler({ sessionUserId: owner.id, resource: privateFile });
  const ownerResponse = await asOwner.handler(post(validPayload));

  assert.equal(ownerResponse.status, 200);
  assert.equal((await ownerResponse.json()).cacheClassification, 'PRIVATE');

  const asOtherUser = makeHandler({
    sessionUserId: 'another-user',
    resource: privateFile,
  });
  const otherResponse = await asOtherUser.handler(post(validPayload));
  assert.equal(otherResponse.status, 404);
  assert.equal(await otherResponse.text(), '');

  const asGuest = makeHandler({ resource: privateFile });
  assert.equal((await asGuest.handler(post(validPayload))).status, 404);
});

test('database role claims do not grant non-owner private access', async () => {
  const privateFile = { ...publicApproved, visibility: 'PRIVATE' as const };
  const moderator = { ...owner, id: 'moderator-user', role: 'moderator' as const };
  const admin = { ...owner, id: 'admin-user', role: 'admin' as const };

  for (const user of [moderator, admin]) {
    const { handler } = makeHandler({
      sessionUserId: user.id,
      currentUser: user,
      resource: privateFile,
    });
    assert.equal((await handler(post(validPayload))).status, 404, user.role);
  }
});

test('pending, changes-requested, rejected, and deleted resources are denied', async () => {
  const statuses: ResourceFile['status'][] = [
    'PENDING',
    'CHANGES_REQUESTED',
    'REJECTED',
  ];
  for (const status of statuses) {
    const { handler } = makeHandler({
      sessionUserId: owner.id,
      resource: { ...publicApproved, status },
    });
    assert.equal((await handler(post(validPayload))).status, 404, status);
  }

  const deleted = makeHandler({
    sessionUserId: owner.id,
    resource: { ...publicApproved, deletedAt: new Date() },
  });
  assert.equal((await deleted.handler(post(validPayload))).status, 404);

  const missing = makeHandler({ resource: null });
  assert.equal((await missing.handler(post(validPayload))).status, 404);
});

test('disabled or missing authenticated users are denied', async () => {
  for (const currentUser of [
    { ...owner, disabled: true },
    null,
  ]) {
    const { handler } = makeHandler({
      sessionUserId: owner.id,
      currentUser,
      resource: { ...publicApproved, visibility: 'PRIVATE' },
    });
    assert.equal((await handler(post(validPayload))).status, 404);
  }
});

test('invalid resource identifiers and extra client-supplied key fields are rejected', async () => {
  const { handler, calls } = makeHandler();
  const invalidUuid = await handler(post({ ...validPayload, resourceId: 'not-a-uuid' }));
  const arbitraryKey = await handler(
    post({ ...validPayload, objectKey: 'uploads/victim/private.pdf' }),
  );

  assert.equal(invalidUuid.status, 400);
  assert.equal(arbitraryKey.status, 400);
  assert.deepEqual(calls.resourceIds, []);
});

test('oversized and non-JSON bodies are rejected before database access', async () => {
  const { handler, calls } = makeHandler();
  const oversized = new Request(
    'https://app.test/api/internal/worker/authorize',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceToken}`,
        'Content-Type': 'application/json',
      },
      body: 'x'.repeat(2049),
    },
  );
  const invalidType = post(validPayload, {
    'Content-Type': 'application/jsonp',
  });

  assert.equal((await handler(oversized)).status, 413);
  assert.equal((await handler(invalidType)).status, 415);
  assert.deepEqual(calls.resourceIds, []);
});

test('service authentication is required and fails closed when unconfigured', async () => {
  const validHandler = makeHandler().handler;
  const noToken = await validHandler(
    post(validPayload, { Authorization: 'Bearer attacker-token' }),
  );
  assert.equal(noToken.status, 401);

  const missingToken = makeHandler({ token: 'short' }).handler;
  assert.equal((await missingToken(post(validPayload))).status, 503);
});

test('identity headers cannot impersonate a logged-in user', async () => {
  const { handler, calls } = makeHandler({
    resource: { ...publicApproved, visibility: 'PRIVATE' },
  });
  const response = await handler(
    post(validPayload, { 'X-User-Id': owner.id, 'X-User-Role': 'admin' }),
  );

  assert.equal(response.status, 404);
  assert.deepEqual(calls.userIds, []);
});

test('session validation failures are unavailable, not anonymous authorization', async () => {
  const { handler } = makeHandler({
    sessionError: new Error('session lookup failed'),
    resource: { ...publicApproved, visibility: 'PRIVATE' },
  });
  const response = await handler(post(validPayload));

  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('each request uses fresh resource state', async () => {
  let resource: ResourceFile = publicApproved;
  const handler = createWorkerAuthorizationHandler({
    serviceToken,
    getSessionUserId: async () => null,
    getUserById: async () => null,
    getResourceById: async () => resource,
  });

  assert.equal((await handler(post(validPayload))).status, 200);
  resource = { ...resource, visibility: 'PRIVATE' };
  assert.equal((await handler(post(validPayload))).status, 404);
});

test('backend errors do not expose object keys or provider details', async () => {
  const { handler } = makeHandler({
    sessionError: new Error('provider details and session token'),
  });
  const response = await handler(post(validPayload));
  const body = await response.text();

  assert.equal(response.status, 503);
  assert.doesNotMatch(body, /provider details|session token|uploads\//i);
});
