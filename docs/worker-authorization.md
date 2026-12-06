# Worker authorization and storage

## Status and boundaries

The application has a canonical PostgreSQL user model, an `upload_records`
storage registry, Auth.js Google sessions, and a private Worker authorization
endpoint. Upload, completion, and download APIs reuse the `file-storage`
branch's S3/B2 implementation and validation behavior. The current mock catalog
and PDF preview UI remain unchanged; no upload or moderation UI has been wired
to these APIs.

The Worker never connects to PostgreSQL, receives database credentials, or
resolves an object key from client input. The backend checks current identity,
resource state, ownership, approval, visibility, and object mapping before the
Worker signs a request to the fixed B2 bucket.

## Canonical identity and authorization

`users` is the authoritative application and OAuth user table. Auth.js uses
that table with the canonical `accounts`, `sessions`, and
`verification_tokens` tables. Google account identifiers and existing
Auth.js sessions are retained by the forward migration. The `disabled` field
is retained from the integration branch as an account-status extension; role,
profile, reputation, and registration metadata come from the reference user
database schema.

The canonical `sessions` table keeps its UUID primary key and unique session
token. Auth.js's Drizzle adapter requires a token-primary-key type, so the
adapter uses a narrow table projection over the same physical table; no second
session store is created.

Google sign-in still requires a verified institutional email ending in
`@vitstudent.ac.in` or `@vit.ac.in`. The Auth.js database session establishes an
authenticated identity, which is then checked against the current `users` row.
Guest identity uses an encrypted Auth.js JWT in an HttpOnly, SameSite=Lax
cookie. Next.js Proxy issues or refreshes this low-privilege identity when
`AUTH_SECRET` is configured. An authenticated Auth.js identity takes
precedence; the guest identity is never transferred to the signed-in user.

No role, ownership, approval, or permission claim from a cookie or request
header grants access. The database is authoritative for the current upload and
the current account state. The reference branch's unsigned `x-user-id` and
Bearer identity helper is not used.

The active policy is:

- `APPROVED` + `PUBLIC`: guests and valid authenticated users may read.
- `APPROVED` + `PRIVATE`: only the valid, enabled uploader may read.
- `PENDING`, `CHANGES_REQUESTED`, `REJECTED`, deleted, missing, or invalid:
  denied, including to the uploader.
- Moderator/admin roles do not bypass private ownership; no existing backend
  moderation policy on this branch grants that access.

## Canonical storage schema and migration

`upload_records` is the only active storage-metadata registry. Its existing
object key, uploader, filename, content type, size, status, file URL, and
creation metadata are retained, with a separate `visibility` field and
`deleted_at` marker. New uploads default to `PRIVATE` and `PENDING`.

The forward migration `0001_canonical_users_and_upload_records.sql`:

- Renames the integration branch's singular Auth.js tables to the canonical
  plural tables, preserving user IDs, Google accounts, sessions, and
  verification tokens.
- Adds the user profile, role, reputation, and relationship schema from
  `original/user-database`, retaining the integration branch's `disabled`
  state.
- Creates or extends `upload_records` and migrates each `resource_files` row,
  retaining its ID, uploader, object key, type, size, moderation state,
  visibility, and deletion state. It then drops `resource_files`.
- Stops with an explicit migration error if a `resource_files` row collides
  with an existing `upload_records` object key or UUID, rather than silently
  discarding either record.
- When extending older `upload_records` rows that have no visibility column,
  preserves the prior `file-storage` behavior by marking only previously
  `APPROVED` rows `PUBLIC`; all other rows remain `PRIVATE`. Existing explicit
  visibility values are retained.

The prior migration is not rewritten. This forward migration has not been
applied to any database.

## Upload and download APIs

The selectively ported APIs preserve the reference upload flow:

- `POST /api/upload/presigned-url` allocates a generated, uploader-scoped
  object key and upload endpoint.
- `POST /api/upload/file` accepts one bounded multipart file, validates its
  filename, type, size, and signature, then uploads it to private B2 storage.
- `POST /api/upload/complete` verifies B2 metadata and file signature before
  inserting a pending `upload_records` row.
- New `file_url` values keep the existing website path prefix and use the
  application resource UUID:
  `/api/upload/download/<upload_records.id>`.
- The download route also supports legacy
  `/api/upload/download/<object-key>` URLs. It resolves the exact key through
  `upload_records` and applies current authorization before accessing B2; it
  never treats the URL suffix as a direct B2 request.

The route supports GET, HEAD, and single byte-range GETs, each with a fresh
identity and resource authorization check. Existing legacy URLs retain the
same path prefix. New resource URLs carry only the application UUID, not a B2
URL or object key.

## Worker contract and website-domain compatibility

Configure the Worker on the existing website-domain route
`/api/upload/download/*` and the existing `/resources/*` compatibility route.
New UUID paths are authorized at
`POST /api/internal/worker/authorize`; every GET, HEAD, and Range GET is
authorized independently before B2 retrieval. The Worker forwards only the
browser cookie and its server-only service credential to the HTTPS backend.
For a first-time guest, it relays only the backend's validated, Secure,
HttpOnly, host-only guest cookie and disables caching on that response.

The backend accepts exactly a resource UUID, the `file-delivery` operation,
and GET or HEAD. It selects the object key and metadata from `upload_records`
by UUID. The response is no-store; client-supplied object keys, bucket names,
identity headers, and authorization claims are not accepted.

When the Worker receives a legacy non-UUID path under the download prefix, it
forwards the request to the configured application origin. The application
download route then performs the legacy database lookup and authorization.
The Worker does not use a legacy path suffix to construct a B2 request.
`workers_dev` is disabled so there is no separate public Worker URL. Both
same-domain routes are deployment prerequisites and have not been configured.

## Configuration and cache lifecycle

Configure these names server-side; never put their values in source or docs:

- Application: `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`,
  `AUTH_GOOGLE_SECRET`, and `WORKER_AUTH_TOKEN`.
- Direct storage APIs: `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET_NAME`,
  `B2_KEY_ID`, and `B2_APPLICATION_KEY`.
- Worker: `B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY`, `B2_ENDPOINT`,
  `BUCKET_NAME`, `VITPREP_AUTHORIZATION_URL`, and
  `VITPREP_AUTHORIZATION_TOKEN`.

The Worker classifies only approved/public resources as cacheable. Private
resources use `private, no-store`; authorization responses are always
no-store. Cloudflare cache rules must not bypass the Worker, and access must be
revoked in the database before the corresponding cached URL is purged. No
Cloudflare cache purge integration or deployment-specific route is configured
here.

## Verification

The mocked checks do not require a database, B2, or Cloudflare credentials:

```sh
npm run test:authorization
npm run lint
npx tsc --noEmit
cd cloudflare-b2-worker && npm test
```

If TypeScript reports missing `.next` page references, regenerate the
Next.js-generated types before rerunning the standard project check; the
source-only check for this change excluded stale generated `.next` files.

Applying database migrations, configuring real credentials, connecting the
mock catalog to storage, configuring a same-domain Worker route, and deploying
remain operational tasks. None was performed here.
