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
present in the inspected repository branches. The current branch now has the
minimal Auth.js identity/session schema and `resource_files` registry described
below, but still has no upload/storage routes or production cache integration.
This Worker project does not claim to reproduce or replace an existing
production Cloudflare configuration. Existing application URLs are unchanged.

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

The application endpoint validates the cookie through Auth.js, resolves the
current user and role from PostgreSQL, resolves the resource ID through
`resource_files`, and returns a JSON response like:

```json
{
  "authorized": true,
  "resourceId": "resource UUID",
  "objectKey": "uploads/<stable-user-segment>/<generated-file-name>.pdf",
  "contentType": "application/pdf",
  "contentLength": 1234,
  "status": "APPROVED",
  "visibility": "PUBLIC",
  "cacheClassification": "PUBLIC"
}
```

`objectKey`, `status`, and `visibility` come from current database rows, never
the request. The endpoint permits approved/public resources for guests and
active users, and approved/private resources only for their active uploader.
Other roles do not bypass owner checks. Pending, changes-requested, rejected,
deleted, missing, or invalid resources are denied. The Worker additionally
requires an approved status, matching resource ID, consistent cache
classification, valid metadata, and a safe object-key shape. Unauthorized and
missing resources produce the same not-found response.

The endpoint is implemented at
`src/app/api/internal/worker/authorize/route.ts`, with its policy helper at
`src/lib/worker-resource-authorization.ts`. It requires the database migration
and matching `WORKER_AUTH_TOKEN` / `VITPREP_AUTHORIZATION_TOKEN` secrets. The
current mock catalog has no registry rows or production upload workflow, so it
cannot be delivered through this Worker yet. See the repository's
[authorization integration guide](../../docs/worker-authorization.md).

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
- Approved/private and owner-authorized: `private, no-store`; private B2
  fetches request `cacheTtl: 0`.
- Pending, changes-requested, rejected, deleted, unauthorized, or missing:
  denied and not cacheable.

The app must revoke database authorization before purging the stable Worker
URL for a resource whose status, visibility, content, or deletion state
changes. No resource mutation or Cloudflare purge route exists yet; implement
that application-side invalidation with a server-only Cloudflare token and the
configured Worker host before publishing files. Cloudflare zone rules must not
serve a cached response before the Worker has performed current authorization.

The B2 bucket-level Cache-Control setting described in the official sample
must be coordinated with this per-resource policy. Do not set bucket-wide
public caching for private objects without confirming that Worker
authorization runs before every access and that the deployment's cache rules
cannot bypass it.
