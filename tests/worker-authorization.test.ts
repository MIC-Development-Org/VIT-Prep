import assert from 'node:assert/strict';
import test from 'node:test';
import {
  validateAuthenticatedUserIdentity,
  type RequesterIdentity,
} from '../src/lib/resource-access';
import {
  createWorkerAuthorizationHandler,
  type ResourceFile,
  type WorkerAuthorizationDependencies,
} from '../src/lib/worker-resource-authorization';

const serviceToken = 'test-worker-service-token-fixture-32-bytes';
const resourceId = '9d4c0af0-2222-4222-8222-123456789abc';
const ownerId = 'user-owner';
const guestIdentity: RequesterIdentity = {
  kind: 'guest',
  id: 'guest:9d4c0af0-2222-4222-8222-123456789abc',
};
const ownerIdentity: RequesterIdentity = {
  kind: 'user',
  id: ownerId,
  role: 'contributor',
};
const publicApproved: ResourceFile = {
  id: resourceId,
  uploaderId: ownerId,
  objectKey: 'uploads/user-owner/12345678-1234-4234-8234-notes.pdf',
  contentType: 'application/pdf',
  contentLength: 100,
  status: 'APR',
  visibility: 'PUB',
  deletedAt: null,
  currentVersion: 1,
};

function makeHandler({
  identity = { kind: 'anonymous' },
  resource = publicApproved,
  token = serviceToken,
  identityError,
  hasActiveReviewer = async () => false,
}: {
  identity?: RequesterIdentity;
  resource?: ResourceFile | null;
  token?: string | undefined;
  identityError?: Error;
  hasActiveReviewer?: WorkerAuthorizationDependencies['hasActiveReviewer'];
} = {}) {
  const calls = {
    identities: 0,
    resourceIds: [] as string[],
  };
  const handler = createWorkerAuthorizationHandler({
    serviceToken: token,
    getRequesterIdentity: async () => {
      calls.identities += 1;
      if (identityError) throw identityError;
      return identity;
    },
    getResourceById: async (id) => {
      calls.resourceIds.push(id);
      return resource;
    },
    hasActiveReviewer,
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
  operation: 'PV',
  method: 'GET',
};

test('a validated guest may access approved public metadata only', async () => {
  const { handler, calls } = makeHandler({ identity: guestIdentity });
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
    status: 'APR',
    visibility: 'PUB',
    cacheClassification: 'PUBLIC',
  });
  assert.equal(calls.identities, 1);
  assert.deepEqual(calls.resourceIds, [resourceId]);
});

test('authenticated public access uses the validated canonical user identity', async () => {
  const { handler } = makeHandler({ identity: ownerIdentity });
  const response = await handler(post(validPayload));

  assert.equal(response.status, 200);
});

test('anonymous requests cannot use public resources without a validated guest identity', async () => {
  const { handler } = makeHandler({ identity: { kind: 'anonymous' } });
  assert.equal((await handler(post(validPayload))).status, 404);
});

test('missing, disabled, or mismatched database users invalidate Auth.js identity', () => {
  assert.deepEqual(
    validateAuthenticatedUserIdentity(ownerId, {
      id: ownerId,
      disabled: false,
      role: 'contributor',
    }),
    ownerIdentity,
  );
  assert.deepEqual(
    validateAuthenticatedUserIdentity(ownerId, {
      id: ownerId,
      disabled: true,
      role: 'contributor',
    }),
    { kind: 'invalid' },
  );
  assert.deepEqual(
    validateAuthenticatedUserIdentity(ownerId, undefined),
    { kind: 'invalid' },
  );
  assert.deepEqual(
    validateAuthenticatedUserIdentity(ownerId, {
      id: 'another-user',
      disabled: false,
      role: 'student',
    }),
    { kind: 'invalid' },
  );
});

test('unpublished drafts are owner-only and marked private', async () => {
  const privateFile = {
    ...publicApproved,
    status: 'DFT' as const,
    visibility: 'UNP' as const,
  };
  const asOwner = makeHandler({
    identity: ownerIdentity,
    resource: privateFile,
  });
  const ownerResponse = await asOwner.handler(post(validPayload));

  assert.equal(ownerResponse.status, 200);
  assert.equal((await ownerResponse.json()).cacheClassification, 'PRIVATE');

  const asOtherUser = makeHandler({
    identity: { kind: 'user', id: 'another-user', role: 'student' },
    resource: privateFile,
  });
  assert.equal((await asOtherUser.handler(post(validPayload))).status, 404);

  const asGuest = makeHandler({
    identity: guestIdentity,
    resource: privateFile,
  });
  assert.equal((await asGuest.handler(post(validPayload))).status, 404);
});

test('database role permissions and unsigned identity headers are handled separately', async () => {
  const privateFile = {
    ...publicApproved,
    status: 'DFT' as const,
    visibility: 'UNP' as const,
  };
  const moderator = makeHandler({
    identity: { kind: 'user', id: 'moderator-user', role: 'moderator' },
    resource: privateFile,
  });
  assert.equal((await moderator.handler(post(validPayload))).status, 404);

  const administrator = makeHandler({
    identity: { kind: 'user', id: 'admin-user', role: 'admin' },
    resource: privateFile,
  });
  assert.equal((await administrator.handler(post(validPayload))).status, 200);

  const { handler } = makeHandler({
    identity: guestIdentity,
    resource: privateFile,
  });
  const response = await handler(
    post(validPayload, {
      'X-User-Id': ownerId,
      'X-User-Role': 'admin',
      'X-User-Permissions': 'read:any',
    }),
  );

  assert.equal(response.status, 404);
});

test('pending, changes-requested, rejected, deleted, and missing resources are denied', async () => {
  const statuses: ResourceFile['status'][] = [
    'PND',
    'CHG',
    'REJ',
  ];
  for (const status of statuses) {
    const { handler } = makeHandler({
      identity: ownerIdentity,
      resource: { ...publicApproved, status },
    });
    assert.equal((await handler(post(validPayload))).status, 404, status);
  }

  const deleted = makeHandler({
    identity: ownerIdentity,
    resource: { ...publicApproved, deletedAt: new Date() },
  });
  assert.equal((await deleted.handler(post(validPayload))).status, 404);

  const missing = makeHandler({ resource: null });
  assert.equal((await missing.handler(post(validPayload))).status, 404);
});

test('invalid authenticated identities are denied', async () => {
  const { handler } = makeHandler({
    identity: { kind: 'invalid' },
    resource: publicApproved,
  });
  assert.equal((await handler(post(validPayload))).status, 404);
});

test('invalid resource identifiers and client-supplied object keys are rejected', async () => {
  const { handler, calls } = makeHandler();
  const invalidUuid = await handler(
    post({ ...validPayload, resourceId: 'not-a-uuid' }),
  );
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

test('identity validation failures are unavailable, not anonymous access', async () => {
  const { handler } = makeHandler({
    identityError: new Error('identity lookup failed'),
    resource: {
      ...publicApproved,
      status: 'DFT',
      visibility: 'UNP',
    },
  });
  const response = await handler(post(validPayload));

  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('each request uses fresh resource state', async () => {
  let resource: ResourceFile = publicApproved;
  const handler = createWorkerAuthorizationHandler({
    serviceToken,
    getRequesterIdentity: async () => guestIdentity,
    getResourceById: async () => resource,
    hasActiveReviewer: async () => false,
  });

  assert.equal((await handler(post(validPayload))).status, 200);
  resource = { ...resource, status: 'DFT', visibility: 'UNP' };
  assert.equal((await handler(post(validPayload))).status, 404);
});

test('backend errors do not expose object keys or provider details', async () => {
  const { handler } = makeHandler({
    identityError: new Error('provider details and session token'),
  });
  const response = await handler(post(validPayload));
  const body = await response.text();

  assert.equal(response.status, 503);
  assert.doesNotMatch(body, /provider details|session token|uploads\//i);
});
