# Worker architecture and VIT-Prep contract

## Trust boundaries

- **VIT-Prep application:** validates Auth.js or guest identity and makes each
  current authorization decision.
- **VIT-Prep database:** owns canonical users, upload ownership, moderation,
  visibility, deletion state, and the mapping from resource UUID to B2 key.
- **Cloudflare Worker:** receives a website-domain resource URL, asks the
  backend for authorization and object metadata, then signs a fixed-bucket B2
  request with Backblaze's `aws4fetch` implementation.
- **Backblaze B2:** remains private object storage.

The canonical storage table is `upload_records`. The Worker has no database
client or database credentials and never accepts a B2 object key, bucket, or
upstream URL from the browser.

## Website-domain URL contract

New resources use the application download path with the UUID from
`upload_records`:

```text
https://<application-domain>/api/upload/download/<resource-uuid>
```

The Worker also retains the existing `/resources/<resource-uuid>` URL as a
compatibility alias. Configure the Worker on both same-domain
`/api/upload/download/*` and `/resources/*` routes. It only processes exact
UUID suffixes as resources. Query strings and other Worker paths are rejected;
no separate `workers.dev` delivery URL is exposed.

The application download route retains compatibility with old
`/api/upload/download/<object-key>` links. For those non-UUID paths, the Worker
forwards the request to the configured HTTPS application origin. The
application then resolves the exact object key through `upload_records` and
applies the same current authorization policy. The Worker never constructs a
B2 URL from that suffix.

## Identity and authorization

Auth.js Google OAuth continues to use database sessions. `users` is the
canonical application and OAuth user table, with `accounts`, `sessions`, and
`verification_tokens` relationships. The branch's singular Auth.js tables
are migrated forward while preserving their IDs and rows.

Guest visitors receive a low-privilege encrypted Auth.js JWT in an HttpOnly,
SameSite=Lax cookie. Auth.js identity takes precedence after sign-in; guest
ownership and privileges are not transferred. The endpoint ignores unsigned
identity headers and JWT role, scope, ownership, approval, or permission claims.
The user and upload records are checked from PostgreSQL for each request.

The Worker sends the browser Cookie and a server-only service credential to
`VITPREP_AUTHORIZATION_URL` over HTTPS. The backend accepts only this JSON
shape:

```json
{
  "resourceId": "resource UUID",
  "operation": "file-delivery",
  "method": "GET"
}
```

`method` may be `GET` or `HEAD`; Range is a GET request and is checked
separately. The backend resolves the UUID through `upload_records` and returns
the current database object key and metadata. No client-supplied key or
permission data is used. On a first-time guest request, the Worker relays only
the backend's validated guest cookie and disables caching for that response.

The authorization policy is:

- `APPROVED` + `PUBLIC`: guest or enabled authenticated user may read.
- `APPROVED` + `PRIVATE`: only the enabled uploader may read.
- Pending, changes-requested, rejected, deleted, missing, or invalid:
  denied.

The helper is at `src/lib/worker-resource-authorization.ts`; the API route is
`src/app/api/internal/worker/authorize/route.ts`.

## B2 and Range behavior

Every UUID GET, HEAD, and Range GET is authorized before contacting B2. The
Worker retains fixed-bucket Signature V4 signing, HTTPS upstream requests,
Range forwarding and bounded retry behavior, `206`/`416` metadata, and bodyless
HEAD responses. Private responses use `private, no-store`; only
approved/public resources receive shared-cache headers.

Cache rules must not serve a cached response before Worker authorization.
Database access should be revoked before purging a URL whose approval,
visibility, or deletion state changes. The application does not currently
include a Cloudflare cache purge integration.

## Migration and deployment state

`0001_canonical_users_and_upload_records.sql` migrates the former
`resource_files` rows into `upload_records` and removes the parallel table. It
preserves explicit visibility and deletion values and aborts on conflicting
storage IDs or keys. Older `upload_records` rows without visibility retain
their established policy: approved rows become public, other rows private.
New uploads are private and pending by default. No migration has been applied.

The Worker is not deployed, and its same-domain route is not configured.
`workers_dev` is disabled. See the repository's
[application integration guide](../../docs/worker-authorization.md) for
remaining setup and validation commands.
