# Authentication, resource authorization, and PDF delivery

## MongoDB database model

MongoDB stores Auth.js users, OAuth accounts, database sessions, and
verification tokens, as well as resource file metadata, catalog fields,
review assignments/events, reports, and reputation records. User identity and
resource ownership are resolved against these collections; B2 remains the
primary binary store. The additional Dropbox workflow uses separate
MongoDB-backed resource records and Dropbox object paths.

The application creates indexes for its primary collections when connecting.
The `db:migrate:mongodb` task creates the secondary workflow's collections and
indexes; it does not migrate historical PostgreSQL rows or sessions.

Auth.js requires a verified Google email ending in `@vitstudent.ac.in` or
`@vit.ac.in`. Disabled accounts are rejected at sign-in and rechecked against
the current MongoDB user when resolving a session. Guest identities are
encrypted Auth.js JWTs in HttpOnly, SameSite=Lax cookies. Next.js Proxy issues
them for normal site visits; the Worker authorization endpoint can issue and
relay one on a first direct file request. New guest-cookie responses are
uncacheable. The signed-in canonical user identity takes precedence over a
guest identity.

Auth.js requires a verified Google email ending in `@vitstudent.ac.in` or
`@vit.ac.in`. Disabled accounts are rejected at sign-in and rechecked against
the current database user when resolving a session. Guest identities are
encrypted Auth.js JWTs in HttpOnly, SameSite=Lax cookies. Next.js Proxy issues
them for normal site visits; the Worker authorization endpoint can issue and
relay one on a first direct file request. New guest-cookie responses are
uncacheable. The signed-in canonical user identity takes precedence over a
guest identity.

Authorization is MongoDB-authoritative. Only published states are public:

- `DFT`, `PND`, `REJ`, `CHG`, `WDR`, and `DEL` are unpublished.
- `APR` and `ARC` are published and public.
- Resources marked for migration review are not silently exposed.
- Guests may report published resources; only current moderators can flag a
  published resource, which moves it to `CHG` and removes public visibility.
- Pending, changes-requested, rejected, deleted, missing, anonymous, or invalid
  requests are denied file delivery.
- JWT claims, role headers, ownership claims, and caller-supplied object keys
  do not grant access.

Reviewers are assigned per resource and version. A reviewer can decide a
pending resource only while their assignment is active for its current file
version. Contributors cannot review their own submissions, including when
their account has moderator or admin role. Submission status changes revoke
pending reviewer invitations and close active assignments. Decisions,
comments, assignments, file replacements, reports, and report resolutions are
recorded in `resource_review_events`.

MongoDB report collections store report reasons, details, reporter identity,
and resolution status. The reporter is either a canonical user or a validated
guest identity. Moderators can resolve a report or atomically flag and hide its
published resource. Logical deletion does not physically purge the B2 object
or retained file versions; physical cleanup remains a separate operational
task and must not remove objects still referenced by active or archived
metadata.

## Request and upload flow

The catalog calls `GET /api/resources`, which returns public approved resources
and the authenticated user's own non-deleted resources from MongoDB. Resource
IDs are resource UUIDs, and delivery URLs retain the existing
`/api/upload/download/<uuid>` format. Demo entries with non-UUID IDs are not
previewed or opened as external URLs.

Authenticated uploads use `POST /api/upload/file` with the file and academic
metadata in one multipart request. The backend validates the file, creates the
B2 object key, uploads and verifies the object, then transactionally inserts
`resource_files` and `resource_catalog` rows. The response exposes the resource
UUID and same-domain delivery URL, never the B2 key. New resources are
unpublished drafts until submitted for review. Resource transitions and
metadata edits use `/api/resources/<uuid>`.

For each GET, HEAD, or Range GET, the Worker sends the browser cookie and its
service credential to `POST /api/internal/worker/authorize`. The backend
validates identity, checks current MongoDB resource state and permissions, and
only then returns the resolved key and content metadata. The Worker signs the
fixed-bucket B2 request; it does not access MongoDB or accept object keys from
clients. The application download route provides the same identity and
authorization checks as a local fallback and supports GET, HEAD, and byte
ranges. PDFs are returned inline for the browser viewer.

`ResourcePreviewModal` derives its URL only from the resource UUID, checks it
with HEAD, then embeds the same-domain URL in a browser PDF viewer. Browser
rendering and its Range requests remain subject to the Worker authorization
check on every request.

## Deployment and configuration

The Worker must be configured on the existing website-domain routes
`/api/upload/download/*` and `/resources/*`. Those route entries remain
commented in `cloudflare-b2-worker/wrangler.toml`; no DNS, Cloudflare route, or
deployment changes were made. Until that route is configured, the application
fallback serves delivery requests directly from B2.

Configure these values only in their intended secret/configuration stores:

- Application: `MONGODB_URI`, `MONGODB_DB`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`,
  `AUTH_GOOGLE_SECRET`, and `WORKER_AUTH_TOKEN`.
- Application B2 fallback/upload: `B2_ENDPOINT`, `B2_REGION`,
  `B2_BUCKET_NAME`, `B2_KEY_ID`, and `B2_APPLICATION_KEY`.
- Worker: `B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY`, `B2_ENDPOINT`,
  `BUCKET_NAME`, `BACKEND_URL`, and
  `VITPREP_AUTHORIZATION_TOKEN`.

Set `BACKEND_URL` in the root `.env` to the HTTPS origin of the public tunnel
that forwards to this app, without an API path. The root runner passes it to
the local Worker, which appends `/api/internal/worker/authorize`. If you start
Wrangler without the root runner, add the same `BACKEND_URL` to
`cloudflare-b2-worker/.dev.vars`. For a deployed Worker, configure it as a
Worker variable in Cloudflare. Browser API calls remain relative to the page
origin and do not need this variable.

Use the tunnel's public HTTPS origin, for example
`BACKEND_URL=https://your-tunnel.example`, not `localhost` and not the full
authorization path. For Google sign-in, also add
`https://your-tunnel.example/api/auth/callback/google` to the OAuth client's
authorized redirect URIs. If Auth.js generates callback URLs with the wrong
origin, set `AUTH_URL=$BACKEND_URL` in the root `.env` and restart the app.

All file-delivery and authorization responses use no-store headers so changes
to publication state, assignments, or permissions take effect without stale
shared-cache responses. No secrets or environment values belong in source
control or documentation.

## Verification

Run the application authorization and schema tests with:

```sh
npm run test:authorization
```

Run Worker tests from `cloudflare-b2-worker` with:

```sh
npm test
```

To install dependencies, run the app and Worker checks, build the app, and then
start both local services with coordinated shutdown. The runner starts Next.js
in HTTPS development mode at `https://localhost:3000`:

```sh
bash scripts/dev-all.sh
```

The script loads `BACKEND_URL` from the existing root `.env` without printing
it, creates no secrets, and applies no database migrations. It also requires a
local `cloudflare-b2-worker/.dev.vars` for Worker secrets and completed
non-secret B2 bindings in `wrangler.toml`. Create `.dev.vars` from
`.dev.vars.template` and supply development-only credentials yourself. The
backend URL must be an HTTPS public tunnel origin; the Worker rejects HTTP and
the local `localhost` address is not reachable by the tunneled Worker.

These tests use mocked storage and authorization responses. A configured
database, B2 object, website-domain Worker route, and browser session are still
required for live end-to-end verification. Browser PDF rendering has not been
verified by the unit tests.
