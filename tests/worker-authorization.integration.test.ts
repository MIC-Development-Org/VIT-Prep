import assert from 'node:assert/strict';
import test from 'node:test';
import { handleRequest } from '../cloudflare-b2-worker/index.js';
import { createWorkerAuthorizationHandler } from '../src/lib/worker-resource-authorization';

const resourceId = '9d4c0af0-2222-4222-8222-123456789abc';
const backendUrl = 'https://app.test';
const authUrl = `${backendUrl}/api/internal/worker/authorize`;
const workerToken = 'integration-worker-service-token-fixture-32';
const userId = 'integration-owner';
const resource = {
  id: resourceId,
  uploaderId: userId,
  objectKey: 'uploads/integration-owner/12345678-1234-4234-8234-document.pdf',
  contentType: 'application/pdf',
  contentLength: 100,
  status: 'APR' as const,
  visibility: 'PUB' as const,
  deletedAt: null,
  currentVersion: 1,
};
const workerEnv = {
  B2_APPLICATION_KEY_ID: 'test-key-id',
  B2_APPLICATION_KEY: 'test-b2-key-not-for-production',
  B2_ENDPOINT: 's3.us-west-001.backblazeb2.com',
  BUCKET_NAME: 'vitprep-test-bucket',
  ALLOW_LIST_BUCKET: 'false',
  RCLONE_DOWNLOAD: 'false',
  BACKEND_URL: backendUrl,
  VITPREP_AUTHORIZATION_TOKEN: workerToken,
  ALLOWED_HEADERS: ['range'],
};

test('Worker authorizes each GET, Range, and HEAD against current backend state before B2', async () => {
  let backendCalls = 0;
  let b2Calls = 0;
  const originalFetch = globalThis.fetch;
  const backend = createWorkerAuthorizationHandler({
    serviceToken: workerToken,
    getRequesterIdentity: async (request) => {
      assert.equal(request.headers.get('cookie'), 'authjs.session-token=test-session');
      return { kind: 'user', id: userId, role: 'contributor' };
    },
    getResourceById: async (id) => (id === resourceId ? resource : null),
    hasActiveReviewer: async () => false,
  });

  globalThis.fetch = async (input, init) => {
    if (String(input) === authUrl) {
      backendCalls += 1;
      return backend(new Request(authUrl, init));
    }

    b2Calls += 1;
    const b2Request = input instanceof Request ? input : new Request(input, init);
    if (b2Request.headers.has('range')) {
      return new Response('range bytes', {
        status: 206,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Range': 'bytes 0-10/100',
          'Content-Length': '11',
        },
      });
    }
    return new Response('complete file', {
      status: 200,
      headers: { 'Content-Length': '13' },
    });
  };

  try {
    const baseHeaders = { Cookie: 'authjs.session-token=test-session' };
    const getResponse = await handleRequest(
      new Request(`https://worker.test/api/upload/download/${resourceId}`, {
        headers: baseHeaders,
      }),
      workerEnv,
    );
    const rangeResponse = await handleRequest(
      new Request(`https://worker.test/api/upload/download/${resourceId}`, {
        headers: { ...baseHeaders, Range: 'bytes=0-10' },
      }),
      workerEnv,
    );
    const headResponse = await handleRequest(
      new Request(`https://worker.test/api/upload/download/${resourceId}`, {
        method: 'HEAD',
        headers: baseHeaders,
      }),
      workerEnv,
    );

    assert.equal(getResponse.status, 200);
    assert.equal(rangeResponse.status, 206);
    assert.equal(rangeResponse.headers.get('content-range'), 'bytes 0-10/100');
    assert.equal(headResponse.status, 200);
    assert.equal(await headResponse.text(), '');
    assert.equal(backendCalls, 3);
    assert.equal(b2Calls, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('backend denial and malformed contract prevent any B2 request', async () => {
  const originalFetch = globalThis.fetch;
  let b2Calls = 0;
  const backend = createWorkerAuthorizationHandler({
    serviceToken: workerToken,
    getRequesterIdentity: async () => ({ kind: 'anonymous' }),
    getResourceById: async () => ({
      ...resource,
      status: 'DFT',
      visibility: 'UNP',
    }),
    hasActiveReviewer: async () => false,
  });

  globalThis.fetch = async (input, init) => {
    if (String(input) === authUrl) {
      return backend(new Request(authUrl, init));
    }
    b2Calls += 1;
    return new Response('unexpected');
  };

  try {
    const response = await handleRequest(
      new Request(`https://worker.test/api/upload/download/${resourceId}`),
      workerEnv,
    );
    assert.equal(response.status, 404);
    assert.equal(b2Calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
