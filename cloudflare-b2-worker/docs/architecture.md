# Worker architecture and VIT-Prep contract

## Trust boundaries

- The application validates Auth.js or guest identity and makes each current
  authorization decision.
- MongoDB owns Auth.js identities and sessions, resource ownership, approval,
  visibility, deletion state, catalog metadata, and the resource UUID-to-B2
  mapping.
- The Worker asks the backend for authorization and object metadata, then
  signs a fixed-bucket B2 request with Backblaze's `aws4fetch` implementation.
- Backblaze B2 remains private object storage.

The MongoDB `resource_files` collection is the storage and authorization
registry. The separate `resource_catalog` collection stores academic display
fields and references `resource_files.id`; it contains no storage keys or file
metadata. Auth.js uses the `users`, `accounts`, `sessions`, and
`verification_tokens` collections.

The Worker has no database driver or credentials. It rejects non-UUID paths,
query strings, and client-supplied object keys, buckets, or upstream URLs.

## Website-domain URL contract

New resources use the existing application download path:

```text
https://<application-domain>/api/upload/download/<resource-uuid>
```

The Worker also supports the `/resources/<resource-uuid>` compatibility alias.
Configure both website-domain routes. Query strings and other Worker paths
are rejected, and no separate `workers.dev` delivery URL is exposed.

The application fallback download route also requires a UUID and performs
current identity and authorization checks. It supports GET, HEAD, and byte
ranges, and returns PDFs inline. When the Worker route is configured, the
Worker handles the website-domain delivery request instead.

## Identity and authorization

Google OAuth uses Auth.js database sessions and the MongoDB identity
collections.
Institutional email verification is required; disabled users are denied at
sign-in and rechecked against the current database user when resolving a
session. Guests use an encrypted Auth.js JWT in an HttpOnly, SameSite=Lax
cookie. A first direct file request can receive a new guest cookie from the
authorization endpoint; that response is Secure, host-only, and no-store.

The Worker sends the browser Cookie and server-only service credential to the
HTTPS backend at `${BACKEND_URL}/api/internal/worker/authorize`. `BACKEND_URL`
must be the HTTPS origin reachable by the Worker. The backend accepts only this
JSON shape:

```json
{
  "resourceId": "resource UUID",
  "operation": "file-delivery",
  "method": "GET"
}
```

`method` may be `GET` or `HEAD`; Range is a GET and is independently checked.
The backend resolves the UUID through MongoDB `resource_files` and returns the
database-resolved key and content metadata only after authorization.

- Guests may retrieve only published public resources. Owners and currently
  assigned reviewers may preview resources their database permissions allow;
  admins use their current database role, not a JWT role claim.
- `APR` and `ARC` are published/public. `DFT`, `PND`, `REJ`, `CHG`, `WDR`, and
  `DEL` are unpublished. Legacy approved/private rows migrate to drafts that
  require review.
- Missing, deleted, anonymous, and invalid requests are denied. Pending,
  rejected, and changes-requested resources are never public.

Unsigned identity headers and JWT role, scope, ownership, approval, or
permission claims do not grant access.

## B2 and Range behavior

Every UUID GET, HEAD, and Range GET is authorized before contacting B2. The
Worker retains fixed-bucket Signature V4 signing, HTTPS upstream requests,
Range forwarding and bounded retry behavior, `206`/`416` metadata, and
bodyless HEAD responses. All file responses use `private, no-store` so changes
to permissions and publication state cannot be hidden by shared-cache hits.

Cache rules must not serve a cached response before Worker authorization.
Database access should be revoked before purging a URL whose approval,
visibility, or deletion state changes. The application does not currently
include a Cloudflare cache purge integration.

## Migration and deployment state

The application creates indexes for its primary MongoDB collections when it
connects. The secondary Dropbox workflow has a separate idempotent collection
and index setup. Neither operation copies historical PostgreSQL rows or
sessions into MongoDB.

The Worker is not deployed, and its same-domain routes are not configured.
`workers_dev` is disabled. See the repository's
[application integration guide](../../docs/worker-authorization.md) for
remaining setup and validation commands.
