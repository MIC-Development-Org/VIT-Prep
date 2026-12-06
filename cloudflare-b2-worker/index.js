import { AwsClient } from 'aws4fetch'

// Preserve Backblaze's official Signature V4 and Range-retry approach.
const UNSIGNABLE_HEADERS = [
  'x-forwarded-proto',
  'x-real-ip',
  'accept-encoding',
  'if-match',
  'if-modified-since',
  'if-none-match',
  'if-range',
  'if-unmodified-since',
]
const DOWNLOAD_PATH_PREFIX = '/api/upload/download/'
const RESOURCE_ID_PATTERN =
  /^(?:\/api\/upload\/download|\/resources)\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i
const RESOURCE_VISIBILITIES = new Set(['PUBLIC', 'PRIVATE'])
const RANGE_RETRY_ATTEMPTS = 3
const PUBLIC_CACHE_CONTROL = 'public, max-age=0, s-maxage=3600'
const PRIVATE_CACHE_CONTROL = 'private, no-store'

function isPlaceholder(value) {
  return (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.includes('<') ||
    value.includes('>') ||
    value.toLowerCase().includes('.invalid')
  )
}

function isValidConfiguration(env) {
  return (
    !isPlaceholder(env.B2_APPLICATION_KEY_ID) &&
    !isPlaceholder(env.B2_APPLICATION_KEY) &&
    !isPlaceholder(env.B2_ENDPOINT) &&
    /^[a-z0-9.-]+$/i.test(env.B2_ENDPOINT) &&
    !isPlaceholder(env.BUCKET_NAME) &&
    /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(env.BUCKET_NAME) &&
    !isPlaceholder(env.VITPREP_AUTHORIZATION_URL) &&
    !isPlaceholder(env.VITPREP_AUTHORIZATION_TOKEN) &&
    Array.isArray(env.ALLOWED_HEADERS) &&
    env.ALLOWED_HEADERS.includes('range')
  )
}

function errorResponse(status, message) {
  return Response.json(
    { error: message },
    {
      status,
      headers: {
        'Cache-Control': PRIVATE_CACHE_CONTROL,
        'CDN-Cache-Control': 'no-store',
        'Cloudflare-CDN-Cache-Control': 'no-store',
      },
    },
  )
}

function isValidObjectKey(objectKey) {
  if (
    typeof objectKey !== 'string' ||
    objectKey.length > 1024 ||
    !objectKey.startsWith('uploads/')
  ) {
    return false
  }

  const segments = objectKey.split('/')
  return segments.every(
    (segment) =>
      segment.length > 0 &&
      segment !== '.' &&
      segment !== '..' &&
      /^[A-Za-z0-9._-]+$/.test(segment),
  )
}

function filterHeaders(headers, env) {
  return new Headers(
    Array.from(headers.entries()).filter(
      ([name]) =>
        !UNSIGNABLE_HEADERS.includes(name) &&
        !name.startsWith('cf-') &&
        env.ALLOWED_HEADERS.includes(name),
    ),
  )
}

function getResourceId(pathname) {
  return RESOURCE_ID_PATTERN.exec(pathname)?.[1] ?? null
}

function getGuestSetCookie(headers) {
  const setCookie = headers.get('set-cookie')
  if (!setCookie) return null

  const [cookiePair, ...attributes] = setCookie
    .split(';')
    .map((attribute) => attribute.trim())
  const guestToken = cookiePair.slice('vitprep-guest='.length)
  if (
    !cookiePair.startsWith('vitprep-guest=') ||
    !/^[A-Za-z0-9._-]{1,4096}$/.test(guestToken)
  ) {
    return null
  }

  const normalizedAttributes = attributes.map((attribute) =>
    attribute.toLowerCase(),
  )
  if (
    !normalizedAttributes.includes('httponly') ||
    !normalizedAttributes.includes('secure') ||
    !normalizedAttributes.includes('samesite=lax') ||
    !normalizedAttributes.includes('path=/') ||
    normalizedAttributes.some((attribute) => attribute.startsWith('domain='))
  ) {
    return null
  }

  return setCookie
}

function getApplicationOrigin(env) {
  if (isPlaceholder(env.VITPREP_AUTHORIZATION_URL)) return null
  try {
    const url = new URL(env.VITPREP_AUTHORIZATION_URL)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    return url.origin
  } catch {
    return null
  }
}

async function forwardLegacyDownload(request, env) {
  const origin = getApplicationOrigin(env)
  if (!origin) {
    return errorResponse(503, 'File delivery is not configured.')
  }

  const url = new URL(request.url)
  url.protocol = 'https:'
  url.hostname = new URL(origin).hostname
  url.port = new URL(origin).port
  url.username = ''
  url.password = ''

  const headers = new Headers(request.headers)
  headers.delete('authorization')
  headers.delete('host')

  try {
    return await fetch(
      new Request(url, {
        method: request.method,
        headers,
      }),
    )
  } catch {
    return errorResponse(
      502,
      'Legacy file delivery is temporarily unavailable.',
    )
  }
}

async function authorizeResource(request, env, resourceId) {
  let authorizationUrl
  try {
    authorizationUrl = new URL(env.VITPREP_AUTHORIZATION_URL)
  } catch {
    return {
      error: errorResponse(503, 'File authorization is not configured.'),
    }
  }

  if (
    authorizationUrl.protocol !== 'https:' ||
    authorizationUrl.username ||
    authorizationUrl.password
  ) {
    return {
      error: errorResponse(503, 'File authorization is not configured.'),
    }
  }

  const headers = new Headers({
    Authorization: `Bearer ${env.VITPREP_AUTHORIZATION_TOKEN}`,
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json',
  })
  const cookie = request.headers.get('cookie')
  if (cookie) headers.set('Cookie', cookie)

  let response
  try {
    response = await fetch(authorizationUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        resourceId,
        operation: 'file-delivery',
        method: request.method,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
  } catch {
    return {
      error: errorResponse(
        503,
        'File authorization is temporarily unavailable.',
      ),
    }
  }

  if (
    response.status === 401 ||
    response.status === 403 ||
    response.status === 404
  ) {
    return { error: errorResponse(404, 'File not found.') }
  }
  if (!response.ok) {
    return {
      error: errorResponse(
        503,
        'File authorization is temporarily unavailable.',
      ),
    }
  }

  let authorization
  try {
    authorization = await response.json()
  } catch {
    return {
      error: errorResponse(
        503,
        'File authorization returned an invalid response.',
      ),
    }
  }

  if (
    !authorization ||
    typeof authorization !== 'object' ||
    authorization.authorized !== true ||
    typeof authorization.resourceId !== 'string' ||
    authorization.resourceId.toLowerCase() !== resourceId.toLowerCase() ||
    !isValidObjectKey(authorization.objectKey) ||
    authorization.status !== 'APPROVED' ||
    !RESOURCE_VISIBILITIES.has(authorization.visibility) ||
    typeof authorization.contentType !== 'string' ||
    !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(
      authorization.contentType,
    ) ||
    !Number.isSafeInteger(authorization.contentLength) ||
    authorization.contentLength < 1 ||
    authorization.cacheClassification !==
      (authorization.visibility === 'PUBLIC' ? 'PUBLIC' : 'PRIVATE')
  ) {
    return { error: errorResponse(404, 'File not found.') }
  }

  return {
    objectKey: authorization.objectKey,
    contentType: authorization.contentType,
    contentLength: authorization.contentLength,
    isPublicApproved:
      authorization.status === 'APPROVED' &&
      authorization.visibility === 'PUBLIC',
    guestCookie: getGuestSetCookie(response.headers),
  }
}

function createB2Url(requestUrl, env, objectKey) {
  const url = new URL(requestUrl)
  url.protocol = 'https:'
  url.port = '443'
  url.username = ''
  url.password = ''
  url.hostname = `${env.BUCKET_NAME}.${env.B2_ENDPOINT}`
  url.pathname = `/${objectKey.split('/').map(encodeURIComponent).join('/')}`
  url.search = ''
  url.hash = ''
  return url
}

function addCachePolicy(
  response,
  isPublicApproved,
  requestMethod,
  fileMetadata,
  isRangeRequest,
  guestCookie,
) {
  const headers = new Headers(response.headers)
  const cacheControl =
    isPublicApproved && !guestCookie
      ? PUBLIC_CACHE_CONTROL
      : PRIVATE_CACHE_CONTROL
  headers.set('Cache-Control', cacheControl)
  headers.set('CDN-Cache-Control', cacheControl)
  headers.set('Cloudflare-CDN-Cache-Control', cacheControl)
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Content-Type', fileMetadata.contentType)
  if (guestCookie) headers.set('Set-Cookie', guestCookie)
  if (!isRangeRequest && !headers.has('Content-Length')) {
    headers.set('Content-Length', String(fileMetadata.contentLength))
  }

  const bodylessStatus = [204, 205, 304].includes(response.status)
  return new Response(
    requestMethod === 'HEAD' || bodylessStatus ? null : response.body,
    {
      status: response.status,
      statusText: response.statusText,
      headers,
    },
  )
}

function sanitizeB2Response(
  response,
  isPublicApproved,
  requestMethod,
  fileMetadata,
  isRangeRequest,
  guestCookie,
) {
  if (response.status === 416) {
    const headers = new Headers()
    const contentRange = response.headers.get('content-range')
    const acceptRanges = response.headers.get('accept-ranges')
    if (contentRange) headers.set('Content-Range', contentRange)
    if (acceptRanges) headers.set('Accept-Ranges', acceptRanges)
    return addCachePolicy(
      new Response(null, { status: 416, headers }),
      false,
      requestMethod,
      fileMetadata,
      isRangeRequest,
      guestCookie,
    )
  }

  if (!response.ok) {
    return errorResponse(
      response.status === 404 ? 404 : 502,
      response.status === 404
        ? 'File not found.'
        : 'File could not be retrieved.',
    )
  }

  return addCachePolicy(
    response,
    isPublicApproved,
    requestMethod,
    fileMetadata,
    isRangeRequest,
    guestCookie,
  )
}

function privateFetchOptions(isPublicApproved) {
  return isPublicApproved
    ? undefined
    : { cf: { cacheTtl: 0, cacheEverything: false } }
}

async function fetchB2(signedRequest, requestMethod, isPublicApproved) {
  const options = privateFetchOptions(isPublicApproved)
  const range = signedRequest.headers.has('range')

  if (!range) {
    const response = await fetch(signedRequest, options)
    return requestMethod === 'HEAD'
      ? new Response(null, {
          headers: response.headers,
          status: response.status,
          statusText: response.statusText,
        })
      : response
  }

  let attempts = RANGE_RETRY_ATTEMPTS
  let response
  do {
    const controller = new AbortController()
    response = await fetch(signedRequest.url, {
      method: signedRequest.method,
      headers: signedRequest.headers,
      signal: controller.signal,
      ...options,
    })

    if (response.headers.has('content-range')) {
      break
    }
    if (!response.ok) {
      break
    }

    attempts -= 1
    if (attempts > 0) controller.abort()
  } while (attempts > 0)

  if (attempts <= 0 && !response.headers.has('content-range')) {
    console.error(
      'B2 range request did not return Content-Range after retries.',
    )
    return errorResponse(502, 'File range could not be retrieved.')
  }

  return requestMethod === 'HEAD'
    ? new Response(null, {
        headers: response.headers,
        status: response.status,
        statusText: response.statusText,
      })
    : response
}

export async function handleRequest(request, env) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response(null, {
      status: 405,
      statusText: 'Method Not Allowed',
      headers: {
        Allow: 'GET, HEAD',
        'Cache-Control': PRIVATE_CACHE_CONTROL,
      },
    })
  }

  const requestUrl = new URL(request.url)
  if (requestUrl.search) return errorResponse(404, 'File not found.')
  const resourceId = getResourceId(requestUrl.pathname)
  if (!resourceId) {
    if (requestUrl.pathname.startsWith(DOWNLOAD_PATH_PREFIX)) {
      return forwardLegacyDownload(request, env)
    }
    return errorResponse(404, 'File not found.')
  }

  if (!isValidConfiguration(env)) {
    return errorResponse(503, 'File delivery is not configured.')
  }

  const authorization = await authorizeResource(request, env, resourceId)
  if (authorization.error) return authorization.error

  const url = createB2Url(request.url, env, authorization.objectKey)
  const requestHeaders = new Headers()
  const range = request.headers.get('range')
  if (range) requestHeaders.set('range', range)

  let response
  try {
    const client = new AwsClient({
      accessKeyId: env.B2_APPLICATION_KEY_ID,
      secretAccessKey: env.B2_APPLICATION_KEY,
      service: 's3',
    })
    const signedRequest = await client.sign(url.toString(), {
      method: 'GET',
      headers: filterHeaders(requestHeaders, env),
    })
    response = await fetchB2(
      signedRequest,
      request.method,
      authorization.isPublicApproved,
    )
  } catch {
    console.error('B2 file retrieval failed.')
    return errorResponse(502, 'File could not be retrieved.')
  }

  return sanitizeB2Response(
    response,
    authorization.isPublicApproved,
    request.method,
    authorization,
    Boolean(request.headers.get('range')),
    authorization.guestCookie,
  )
}

export default {
  fetch: handleRequest,
}
