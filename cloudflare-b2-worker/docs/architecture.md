# Worker architecture and VIT-Prep contract

## Component boundary

- **VIT-Prep application:** validates the requester's identity and makes the
  current authorization decision.
- **VIT-Prep database:** remains authoritative for user roles, resource
  ownership, approval, visibility, and the mapping from resource ID to B2 key.
- **Cloudflare Worker:** receives a resource ID, obtains an authorization and
  object-resolution result from the application, signs a fixed-bucket B2
  request with the official Backblaze `aws4fetch` implementation, and streams
  the response.
- **Backblaze B2:** remains private object storage.

The Worker does not maintain a user database and does not accept a bucket or
object key from the browser. It accepts only `GET` and `HEAD` at
`/resources/<resource-uuid>`; query strings, bucket-list requests, and paths
that are not resource UUIDs are rejected. The fixed bucket is configured in
`wrangler.toml`.

## Existing repository evidence

The `file-storage` branch has an `upload_records` table containing the object
key, uploader ID, filename, content type, size, status, and website-relative
file URL. Its completion route creates URLs through `maskedDownloadPath`, and
its `/api/upload/download/[...objectKey]` route looks up the row before using
the B2 S3 client to stream the object. That route currently streams the full
object and has no Range handling. The checked-out integration branch is based
on `origin/main` and does not yet include those storage routes or a database.

No Cloudflare Worker, Cloudflare route, or Cloudflare cache configuration was
present in the inspected repository branches. Therefore this Worker project
does not claim to reproduce or replace an existing production Cloudflare
configuration. Existing application URLs are not changed.

## Per-request authorization handshake

For every GET, HEAD, and subsequent Range request, the Worker posts to
`VITPREP_AUTHORIZATION_URL` with:

```json
{
  "resourceId": "resource UUID from the path",
  "operation": "file-delivery",
  "method": "GET or HEAD"
}
```

The Worker supplies the browser's Cookie header and a server-only
`Authorization: Bearer <VITPREP_AUTHORIZATION_TOKEN>` header over HTTPS. It
does not forward user-supplied authorization headers to B2. Redirects from the
authorization service are rejected.

The application endpoint is expected to validate the cookie, resolve the
current user or guest, query current roles and permissions, resolve the
resource ID through the existing database registry, and return a JSON response
like:

```json
{
  "authorized": true,
  "objectKey": "uploads/<stable-user-segment>/<generated-file-name>.pdf",
  "status": "APPROVED",
  "visibility": "PUBLIC"
}
```

`objectKey`, `status`, and `visibility` must come from the database, not the
request. `authorized` must reflect the current database policy for that exact
resource and operation. The Worker validates the returned object-key shape,
status, and visibility, denies redacted resources, and uses the returned key
only after validation. Unauthorized and missing resources produce the same
not-found response.

The app endpoint is not present on the current integration branch. Until it is
implemented, configured, and tested, the Worker cannot authorize access and
must remain undisclosed/unrouted.

## B2 request and Range handling

The Worker adapts the official sample only where required for the resource
authorization boundary. It retains `aws4fetch` signing, HTTPS upstream
requests, GET/HEAD support, and the sample's bounded Range retry behavior.
Only the `range` request header is forwarded and signed. Bucket listing and
Rclone download compatibility remain disabled.

For a Range request, the Worker checks the upstream response for
`Content-Range` and retries up to three times when Cloudflare returns a
successful response without it. If all attempts omit `Content-Range`, it
returns a generic 502 rather than returning a full object as if it were a
partial response. A B2 416 response preserves its `Content-Range` and status.
HEAD responses retain upstream metadata and have no body.

## Cache lifecycle

- Approved + public: `public, max-age=0, s-maxage=3600`.
- Private or otherwise restricted but authorized by the app:
  `private, no-store`; private B2 fetches request `cacheTtl: 0`.
- Unpublished, unauthorized, missing, or redacted: denied and not cacheable.

The app must revoke database authorization before it purges the stable Worker
URL for a resource whose status or visibility changes. The application-side
mutation route must perform Cloudflare URL cache purge using a server-only
token and the configured Worker host. No Worker hostname is hardcoded here.
Cloudflare zone rules must not serve a cached response before the Worker has
performed the current authorization check.

The B2 bucket-level Cache-Control setting described in the official sample
must be coordinated with this per-resource policy. Do not set bucket-wide
public caching for private objects without confirming that Worker
authorization runs before every access and that the deployment's cache rules
cannot bypass it.
