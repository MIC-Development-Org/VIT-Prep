# Authentication, resource authorization, and PDF delivery

## Canonical database model

`drizzle/0000_auth_resource_registry.sql` remains unchanged as the initial
authentication and storage foundation. The forward-only
`0003_canonical_auth_tables.sql` migration consolidates the Auth.js tables
onto the existing canonical application identity:

- Auth.js and application authorization share `users`; OAuth provider links use
  `accounts`, database sessions use `sessions`, and verification tokens use
  `verification_tokens`. `resource_files.uploader_id` and workflow actor
  references point to the same canonical `users.id`.
- `email_verified` records the OAuth provider's email-verification timestamp;
  `is_verified` is a separate application verification flag. The migration
  preserves both meanings and does not infer one from the other.
- The canonical user ID is `varchar(80)`, and resource, review, report, and
  reputation user references use the same type. Existing profile fields are
  retained; `disabled` is added for the current Auth.js sign-in checks.
- `sessions.session_token` remains the primary key required by the configured
  Auth.js Drizzle adapter. The migration refuses to discard any non-empty
  singular auth table and never maps identities by email.
- `resource_files` is the only storage and authorization registry. It owns the
  resource UUID, uploader, B2 object key, content metadata, approval status,
  visibility, and deletion state.
- `resource_catalog` contains only academic display metadata and references
  `resource_files.id`. It has no object keys or storage metadata.

The old unapplied `0001_canonical_users_and_upload_records.sql` migration was
removed. The replacement `0001_resource_catalog.sql` adds only the
resource-to-catalog metadata relation. `0002_resource_review_workflow.sql`
adds review, version, and reporting records. The configured database has
applied through `0002`; `0003_canonical_auth_tables.sql` is pending. Three
legacy `upload_records` have no uploader, so the migration leaves that table
and its rows untouched rather than inventing ownership or deleting data.

Auth.js requires a verified Google email ending in `@vitstudent.ac.in` or
`@vit.ac.in`. Disabled accounts are rejected at sign-in and rechecked against
the current database user when resolving a session. Guest identities are
encrypted Auth.js JWTs in HttpOnly, SameSite=Lax cookies. Next.js Proxy issues
them for normal site visits; the Worker authorization endpoint can issue and
relay one on a first direct file request. New guest-cookie responses are
uncacheable. The signed-in canonical user identity takes precedence over a
guest identity.

Authorization is database-authoritative. The workflow migration adds the
following lifecycle values and enforces that only published states are public:

- `DFT`, `PND`, `REJ`, `CHG`, `WDR`, and `DEL` are unpublished.
- `APR` and `ARC` are published and public.
- Legacy approved-private rows migrate to unpublished drafts with
  `migration_attention` set; they are not silently exposed or treated as
  approved-private resources.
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

The `resource_reports` table stores report reason, details, reporter identity,
and resolution status. The reporter is either a canonical user or a validated
guest identity. Moderators can resolve a report or atomically flag and hide its
published resource. Logical deletion does not physically purge the B2 object
or retained file versions; physical cleanup remains a separate operational
task and must not remove objects still referenced by active or archived
metadata.

## Request and upload flow

The catalog calls `GET /api/resources`, which returns public approved resources
and the authenticated user's own non-deleted resources. Resource IDs are
`resource_files.id` UUIDs, and delivery URLs retain the existing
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
validates identity, checks current `resource_files` state and permissions, and
only then returns the resolved key and content metadata. The Worker signs the
fixed-bucket B2 request; it does not access PostgreSQL or accept object keys
from clients. The application download route provides the same identity and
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

- Application: `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`,
  `AUTH_GOOGLE_SECRET`, and `WORKER_AUTH_TOKEN`.
- Application B2 fallback/upload: `B2_ENDPOINT`, `B2_REGION`,
  `B2_BUCKET_NAME`, `B2_KEY_ID`, and `B2_APPLICATION_KEY`.
- Worker: `B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY`, `B2_ENDPOINT`,
  `BUCKET_NAME`, `VITPREP_AUTHORIZATION_URL`, and
  `VITPREP_AUTHORIZATION_TOKEN`.

All file-delivery and authorization responses use no-store headers so changes
to publication state, assignments, or permissions take effect without stale
shared-cache responses. No secrets or environment values belong in source
control or documentation.

`0002_resource_review_workflow.sql` is registered after the existing
`0000_auth_resource_registry.sql` and `0001_resource_catalog.sql` migrations.
It converts legacy statuses conservatively and creates version, assignment,
event, and report metadata. Review the migration and take a database backup
before applying it through the deployment's normal Drizzle migration process.
The migration has not been applied as part of this change. The workflow
migration preserves original state in `legacy_status` and
`legacy_visibility`, but is not safely reversible after the application starts
writing the new lifecycle. Roll back by restoring the pre-migration database
backup; do not mechanically copy the legacy columns back after new workflow
events or transitions have occurred.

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

The script does not read or print environment values, create secrets, or apply
database migrations. Before starting, it requires the existing root `.env`, a
local `cloudflare-b2-worker/.dev.vars`, and completed non-secret placeholders
in `wrangler.toml`. Create `.dev.vars` from `.dev.vars.template` and supply
development-only credentials yourself. Set `VITPREP_AUTHORIZATION_URL` in
`wrangler.toml` to
`https://localhost:3000/api/internal/worker/authorize`; the Worker intentionally
rejects plain HTTP authorization URLs.

These tests use mocked storage and authorization responses. A configured
database, B2 object, website-domain Worker route, and browser session are still
required for live end-to-end verification. Browser PDF rendering has not been
verified by the unit tests.
