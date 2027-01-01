import assert from 'node:assert/strict'
import test from 'node:test'
import { handleRequest } from '../index.js'

const resourceId = '9d4c0af0-2222-4222-8222-123456789abc'
const backendUrl = 'https://app.test'
const authorizationUrl = `${backendUrl}/api/internal/worker/authorize`
const testEnv = {
  B2_APPLICATION_KEY_ID: 'test-key-id',
  B2_APPLICATION_KEY: 'test-b2-key-not-for-production',
  B2_ENDPOINT: 's3.us-west-001.backblazeb2.com',
  BUCKET_NAME: 'vitprep-test-bucket',
  ALLOW_LIST_BUCKET: 'false',
  RCLONE_DOWNLOAD: 'false',
  BACKEND_URL: backendUrl,
  VITPREP_AUTHORIZATION_TOKEN: 'test-app-token-not-for-production',
  ALLOWED_HEADERS: ['range'],
}

const approvedPublic = {
  authorized: true,
  resourceId,
  objectKey: 'uploads/user-1/12345678-1234-4234-8234-123456789abc-notes.pdf',
  contentType: 'application/pdf',
  contentLength: 100,
  status: 'APR',
  visibility: 'PUB',
  cacheClassification: 'PUBLIC',
}

function responseForAuthorization(body, status = 200) {
  return Response.json(body, { status })
}

async function withMockedFetch(mockFetch, callback) {
  const originalFetch = globalThis.fetch
  globalThis.fetch = mockFetch
  try {
    return await callback()
  } finally {
    globalThis.fetch = originalFetch
  }
}

function request(path = `/api/upload/download/${resourceId}`, init = {}) {
  return new Request(`https://worker.example.invalid${path}`, init)
}

function responseBody(response) {
  return response.text()
}

test('only GET and HEAD are accepted', async () => {
  let fetchCalls = 0
  const response = await withMockedFetch(
    async () => {
      fetchCalls += 1
      return new Response(null)
    },
    () =>
      handleRequest(
        request(`/api/upload/download/${resourceId}`, { method: 'PUT' }),
        testEnv,
      ),
  )

  assert.equal(response.status, 405)
  assert.equal(response.headers.get('allow'), 'GET, HEAD')
  assert.equal(fetchCalls, 0)
})

test('template placeholders fail closed before any network request', async () => {
  let fetchCalls = 0
  const response = await withMockedFetch(
    async () => {
      fetchCalls += 1
      return new Response(null)
    },
    () =>
      handleRequest(request(), {
        ...testEnv,
        BACKEND_URL: 'https://replace-with-app-domain.invalid',
      }),
  )

  assert.equal(response.status, 503)
  assert.equal(fetchCalls, 0)
})

test('backend URL must be an HTTPS origin', async () => {
  for (const invalidUrl of [
    'http://app.test',
    'https://app.test/unexpected-path',
    'https://localhost:3000',
  ]) {
    let fetchCalls = 0
    const response = await withMockedFetch(
      async () => {
        fetchCalls += 1
        return new Response(null)
      },
      () =>
        handleRequest(request(), {
          ...testEnv,
          BACKEND_URL: invalidUrl,
        }),
    )

    assert.equal(response.status, 503, invalidUrl)
    assert.equal(fetchCalls, 0, invalidUrl)
  }
})

test('bucket listings and client-controlled bucket paths are denied', async () => {
  let fetchCalls = 0
  await withMockedFetch(
    async () => {
      fetchCalls += 1
      return new Response(null)
    },
    async () => {
      assert.equal((await handleRequest(request('/'), testEnv)).status, 404)
      assert.equal(
        (
          await handleRequest(
            request(`/other-bucket/api/upload/download/${resourceId}`),
            testEnv,
          )
        ).status,
        404,
      )
      assert.equal(
        (
          await handleRequest(
            request(`/api/upload/download/${resourceId}?bucket=other`),
            testEnv,
          )
        ).status,
        404,
      )
    },
  )
  assert.equal(fetchCalls, 0)
})

test('download URLs containing object keys are rejected without backend access', async () => {
  let fetchCalls = 0
  const response = await withMockedFetch(
    async () => {
      fetchCalls += 1
      return new Response('unexpected')
    },
    () =>
      handleRequest(
        request('/api/upload/download/uploads/user-1/notes.pdf', {
          headers: {
            Authorization: 'Bearer client-controlled',
            Cookie: 'vitprep-guest=guest-token',
            Range: 'bytes=0-10',
          },
        }),
        testEnv,
      ),
  )

  assert.equal(response.status, 404)
  assert.equal(fetchCalls, 0)
})

test('authorization and resolved object key determine the fixed B2 request', async () => {
  const calls = []
  const response = await withMockedFetch(
    async (input, init) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url === authorizationUrl) {
        calls.push({ kind: 'authorization', input, init })
        return responseForAuthorization(approvedPublic)
      }
      calls.push({ kind: 'b2', input, init, url })
      return new Response('pdf bytes', { status: 200 })
    },
    () =>
      handleRequest(
        request(`/api/upload/download/${resourceId}`, {
          headers: { Cookie: 'vitprep-session=test-session' },
        }),
        testEnv,
      ),
  )

  const authorizationCall = calls.find((call) => call.kind === 'authorization')
  const b2Call = calls.find((call) => call.kind === 'b2')
  assert.ok(authorizationCall)
  assert.ok(b2Call)
  assert.equal(authorizationCall.init.method, 'POST')
  assert.equal(
    authorizationCall.init.headers.get('cookie'),
    'vitprep-session=test-session',
  )
  assert.equal(
    authorizationCall.init.headers.get('authorization'),
    `Bearer ${testEnv.VITPREP_AUTHORIZATION_TOKEN}`,
  )
  assert.equal(
    b2Call.url,
    `https://vitprep-test-bucket.${testEnv.B2_ENDPOINT}/${approvedPublic.objectKey}`,
  )
  assert.match(b2Call.input.headers.get('authorization'), /^AWS4-HMAC-SHA256 /)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-disposition'), 'inline')
  assert.equal(await responseBody(response), 'pdf bytes')
})

test('existing /resources UUID URLs remain authorized and deliverable', async () => {
  let authorizationBody
  let b2Url
  const response = await withMockedFetch(
    async (input, init) => {
      if (String(input) === authorizationUrl) {
        authorizationBody = JSON.parse(init.body)
        return responseForAuthorization(approvedPublic)
      }
      b2Url = input instanceof Request ? input.url : String(input)
      return new Response('existing resource content')
    },
    () => handleRequest(request(`/resources/${resourceId}`), testEnv),
  )

  assert.deepEqual(authorizationBody, {
    resourceId,
    operation: 'PV',
    method: 'GET',
  })
  assert.equal(
    b2Url,
    `https://vitprep-test-bucket.${testEnv.B2_ENDPOINT}/${approvedPublic.objectKey}`,
  )
  assert.equal(response.status, 200)
  assert.equal(await responseBody(response), 'existing resource content')
})

test('rejects unsafe database-resolved object keys without contacting B2', async () => {
  let b2Calls = 0
  const response = await withMockedFetch(
    async (input) => {
      if (String(input) === authorizationUrl) {
        return responseForAuthorization({
          ...approvedPublic,
          objectKey: 'uploads/../private.pdf',
        })
      }
      b2Calls += 1
      return new Response('unexpected')
    },
    () => handleRequest(request(), testEnv),
  )

  assert.equal(response.status, 404)
  assert.equal(b2Calls, 0)
})

test('forwards and signs Range, preserving a valid 206 response', async () => {
  let b2Request
  const response = await withMockedFetch(
    async (input, init) => {
      if (String(input) === authorizationUrl)
        return responseForAuthorization(approvedPublic)
      b2Request = input instanceof Request ? input : new Request(input, init)
      return new Response('part', {
        status: 206,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Range': 'bytes 0-3/100',
          'Content-Length': '4',
        },
      })
    },
    () =>
      handleRequest(
        request(`/api/upload/download/${resourceId}`, {
          headers: { Range: 'bytes=0-3' },
        }),
        testEnv,
      ),
  )

  assert.equal(b2Request.headers.get('range'), 'bytes=0-3')
  assert.equal(response.status, 206)
  assert.equal(response.headers.get('content-range'), 'bytes 0-3/100')
  assert.equal(response.headers.get('accept-ranges'), 'bytes')
})

test('retries Range responses without Content-Range and preserves the successful retry', async () => {
  let b2Calls = 0
  const response = await withMockedFetch(
    async (input) => {
      if (String(input) === authorizationUrl)
        return responseForAuthorization(approvedPublic)
      b2Calls += 1
      if (b2Calls < 3)
        return new Response('unexpected full response', { status: 200 })
      return new Response('part', {
        status: 206,
        headers: { 'Content-Range': 'bytes 0-3/100' },
      })
    },
    () =>
      handleRequest(
        request(`/api/upload/download/${resourceId}`, {
          headers: { Range: 'bytes=0-3' },
        }),
        testEnv,
      ),
  )

  assert.equal(b2Calls, 3)
  assert.equal(response.status, 206)
  assert.equal(response.headers.get('content-range'), 'bytes 0-3/100')
})

test('fails closed when Range retries never return Content-Range', async () => {
  let b2Calls = 0
  const response = await withMockedFetch(
    async (input) => {
      if (String(input) === authorizationUrl)
        return responseForAuthorization(approvedPublic)
      b2Calls += 1
      return new Response('full object')
    },
    () =>
      handleRequest(
        request(`/api/upload/download/${resourceId}`, {
          headers: { Range: 'bytes=0-3' },
        }),
        testEnv,
      ),
  )

  assert.equal(b2Calls, 3)
  assert.equal(response.status, 502)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
})

test('HEAD returns B2 metadata without a body', async () => {
  let b2Request
  const response = await withMockedFetch(
    async (input, init) => {
      if (String(input) === authorizationUrl)
        return responseForAuthorization(approvedPublic)
      b2Request = input instanceof Request ? input : new Request(input, init)
      return new Response('ignored body', {
        status: 200,
        headers: { 'Content-Type': 'application/pdf', 'Content-Length': '12' },
      })
    },
    () =>
      handleRequest(
        request(`/api/upload/download/${resourceId}`, { method: 'HEAD' }),
        testEnv,
      ),
  )

  assert.equal(b2Request.method, 'GET')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-length'), '12')
  assert.equal(await responseBody(response), '')
})

test('public resources use private no-store delivery headers', async () => {
  const cases = [
    {
      status: 'APR',
      visibility: 'PUB',
      expected: 'private, no-store',
    },
  ]

  for (const testCase of cases) {
    const response = await withMockedFetch(
      async (input) => {
        if (String(input) === authorizationUrl) {
          return responseForAuthorization({ ...approvedPublic, ...testCase })
        }
        return new Response('authorized content')
      },
      () => handleRequest(request(), testEnv),
    )

    assert.equal(response.status, 200, testCase.status)
    assert.equal(response.headers.get('cache-control'), testCase.expected)
  }
})

test('first-time guest cookies reach the browser without caching the response', async () => {
  const guestCookie =
    'vitprep-guest=valid-token; Path=/; Max-Age=3600; HttpOnly; Secure; SameSite=Lax'
  const response = await withMockedFetch(
    async (input) => {
      if (String(input) === authorizationUrl) {
        return Response.json(approvedPublic, {
          headers: { 'Set-Cookie': guestCookie },
        })
      }
      return new Response('authorized content')
    },
    () => handleRequest(request(), testEnv),
  )

  assert.equal(response.headers.get('set-cookie'), guestCookie)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
})

test('guest cookies without secure host-only attributes are not forwarded', async () => {
  const response = await withMockedFetch(
    async (input) => {
      if (String(input) === authorizationUrl) {
        return Response.json(approvedPublic, {
          headers: {
            'Set-Cookie':
              'vitprep-guest=valid-token; Path=/; HttpOnly; SameSite=Lax; Domain=app.test',
          },
        })
      }
      return new Response('authorized content')
    },
    () => handleRequest(request(), testEnv),
  )

  assert.equal(response.headers.get('set-cookie'), null)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
})

test('authorized private resources disable shared caching', async () => {
  let b2Options
  const response = await withMockedFetch(
    async (input, init) => {
      if (String(input) === authorizationUrl) {
        return responseForAuthorization({
          ...approvedPublic,
          status: 'DFT',
          visibility: 'UNP',
          cacheClassification: 'PRIVATE',
        })
      }
      b2Options = init
      return new Response('private content')
    },
    () => handleRequest(request(), testEnv),
  )

  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.equal(
    response.headers.get('cloudflare-cdn-cache-control'),
    'private, no-store',
  )
  assert.equal(b2Options.cf.cacheTtl, 0)
  assert.equal(b2Options.cf.cacheEverything, false)
})

test('unauthorized private, pending, and rejected resources never reach B2', async () => {
  for (const status of ['DFT', 'PND', 'REJ']) {
    let b2Calls = 0
    const response = await withMockedFetch(
      async (input) => {
        if (String(input) === authorizationUrl) {
          return responseForAuthorization({
            ...approvedPublic,
            authorized: false,
            status,
            visibility: 'UNP',
            cacheClassification: 'PRIVATE',
          })
        }
        b2Calls += 1
        return new Response('unexpected')
      },
      () => handleRequest(request(), testEnv),
    )

    assert.equal(response.status, 404, status)
    assert.equal(b2Calls, 0, status)
  }
})

test('pending and rejected states are denied even if backend marks them authorized', async () => {
  for (const status of ['PND', 'CHG', 'REJ']) {
    let b2Calls = 0
    const response = await withMockedFetch(
      async (input) => {
        if (String(input) === authorizationUrl) {
          return responseForAuthorization({
            ...approvedPublic,
            status,
          })
        }
        b2Calls += 1
        return new Response('unexpected')
      },
      () => handleRequest(request(), testEnv),
    )

    assert.equal(response.status, 404, status)
    assert.equal(b2Calls, 0, status)
  }
})

test('malformed or mismatched authorization metadata never reaches B2', async () => {
  for (const invalid of [
    { ...approvedPublic, resourceId: '00000000-0000-4000-8000-000000000000' },
    { ...approvedPublic, contentType: 'text/html\r\nX-Leak: true' },
    { ...approvedPublic, cacheClassification: 'PRIVATE' },
    { ...approvedPublic, contentLength: -10 },
  ]) {
    let b2Calls = 0
    const response = await withMockedFetch(
      async (input) => {
        if (String(input) === authorizationUrl) {
          return responseForAuthorization(invalid)
        }
        b2Calls += 1
        return new Response('unexpected')
      },
      () => handleRequest(request(), testEnv),
    )

    assert.equal(response.status, 404)
    assert.equal(b2Calls, 0)
  }
})

test('authorization timeout denies the request before B2', async () => {
  let b2Calls = 0
  const response = await withMockedFetch(
    async (input) => {
      if (String(input) === authorizationUrl) {
        throw new Error('timeout')
      }
      b2Calls += 1
      return new Response('unexpected')
    },
    () => handleRequest(request(), testEnv),
  )

  assert.equal(response.status, 503)
  assert.equal(b2Calls, 0)
})

test('redacted resources are denied even if the application response is inconsistent', async () => {
  let b2Calls = 0
  const response = await withMockedFetch(
    async (input) => {
      if (String(input) === authorizationUrl) {
        return responseForAuthorization({
          ...approvedPublic,
          status: 'REDACTED',
        })
      }
      b2Calls += 1
      return new Response('unexpected')
    },
    () => handleRequest(request(), testEnv),
  )

  assert.equal(response.status, 404)
  assert.equal(b2Calls, 0)
})

test('416 responses keep range metadata and do not expose upstream error bodies', async () => {
  const response = await withMockedFetch(
    async (input) => {
      if (String(input) === authorizationUrl)
        return responseForAuthorization(approvedPublic)
      return new Response('upstream credential detail', {
        status: 416,
        headers: { 'Content-Range': 'bytes */100' },
      })
    },
    () =>
      handleRequest(
        request(`/api/upload/download/${resourceId}`, {
          headers: { Range: 'bytes=200-300' },
        }),
        testEnv,
      ),
  )

  assert.equal(response.status, 416)
  assert.equal(response.headers.get('content-range'), 'bytes */100')
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.doesNotMatch(await responseBody(response), /credential detail/i)
})

test('authorization service errors do not leak response details or reach B2', async () => {
  let b2Calls = 0
  const response = await withMockedFetch(
    async (input) => {
      if (String(input) === authorizationUrl) {
        return new Response('authorization-token-internal-error', {
          status: 503,
        })
      }
      b2Calls += 1
      return new Response('unexpected')
    },
    () => handleRequest(request(), testEnv),
  )

  assert.equal(response.status, 503)
  assert.doesNotMatch(
    await responseBody(response),
    /authorization-token-internal-error/i,
  )
  assert.equal(b2Calls, 0)
})

test('B2 error bodies do not leak upstream details', async () => {
  const response = await withMockedFetch(
    async (input) => {
      if (String(input) === authorizationUrl)
        return responseForAuthorization(approvedPublic)
      return new Response('s3 secret-access-key detail', { status: 403 })
    },
    () => handleRequest(request(), testEnv),
  )

  assert.equal(response.status, 502)
  assert.doesNotMatch(await responseBody(response), /secret-access-key/i)
})
