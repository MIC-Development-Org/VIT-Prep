# VIT-Prep Backblaze B2 Worker

This is an isolated Cloudflare Worker project based on Backblaze's official
[`cloudflare-b2`](https://github.com/backblaze-b2-samples/cloudflare-b2) sample.
It retains the sample's `aws4fetch` Signature V4 implementation and Range retry
logic, while requiring a per-request authorization decision from VIT-Prep before
it resolves a database-backed resource to a B2 object key.

The template source was Backblaze `cloudflare-b2` main at
[`bfa7721e8cb4ea195e087a8938a05c532cd21df1`](https://github.com/backblaze-b2-samples/cloudflare-b2/commit/bfa7721e8cb4ea195e087a8938a05c532cd21df1)
(package version `1.2.0`). The official Worker is MIT licensed; its Apache
license file is retained as provided.

## Prerequisites

- Node.js 22 or later.
- npm.
- Development-only B2 credentials and an application authorization endpoint
  for live local delivery. Do not use production credentials for local tests.

The project is intentionally independent of the repository's Next.js package
and lockfile.

## Install and test

From this directory:

```sh
npm ci --ignore-scripts
npm test
```

Tests use synthetic Worker bindings and mocked application/B2 fetch responses.
They do not load local environment files or access production services.

For Wrangler local development, create `.dev.vars` from
`.dev.vars.template` and supply development-only values yourself. The checked-in
template contains placeholders, not usable credentials. The Worker fails
closed until B2 credentials, `BACKEND_URL`, and application authorization
settings are configured. The root `scripts/dev-all.sh` reads `BACKEND_URL` from
the root `.env` and injects it into Wrangler; standalone `npm run dev` requires
it in `.dev.vars`. Never commit `.dev.vars`. With placeholders unchanged, the
Worker returns a non-cacheable 503 and does not contact B2.

## Configuration

Configure these non-secret Worker bindings in `wrangler.toml`:

- `B2_APPLICATION_KEY_ID`
- `B2_ENDPOINT`
- `BUCKET_NAME` — a single fixed private bucket name, never `$path` or `$host`

`BACKEND_URL` is the HTTPS origin of the application, reachable by the Worker.
The Worker appends `/api/internal/worker/authorize`. The root runner reads it
from the repository `.env`; standalone local Wrangler reads it from `.dev.vars`;
deployed Workers need it as a Worker variable in Cloudflare.

`VITPREP_AUTHORIZATION_TOKEN` is the bearer credential the Worker sends to the
application authorization endpoint. It must match the app's
`WORKER_AUTH_TOKEN`. Configure it as a Wrangler secret, not a variable.

The Worker application key and application-to-Worker authorization token must
be secrets, not Wrangler variables:

```sh
npx wrangler secret put B2_APPLICATION_KEY
npx wrangler secret put VITPREP_AUTHORIZATION_TOKEN
```

Do not run these commands until you are ready to configure a specific
development or production environment. This task did not authenticate with
Cloudflare, set secrets, deploy, change DNS, or change B2 bucket settings.

`ALLOW_LIST_BUCKET` and `RCLONE_DOWNLOAD` are disabled. `ALLOWED_HEADERS` only
permits `range`, which is required for PDF partial reads. The Worker ignores
client-supplied bucket names and object keys.

## VIT-Prep integration status

The Worker supports the existing website-domain `/resources/<resource-uuid>`
route and the application download route:

```text
https://<application-domain>/api/upload/download/<resource-uuid>
https://<application-domain>/resources/<resource-uuid>
```

The browser supplies a resource UUID, not a B2 key. Before contacting B2, the
Worker sends the request cookie and UUID to the application authorization
endpoint, which checks current identity and reads the trusted object mapping
from `resource_files`. Non-UUID paths, query strings, and client-supplied
object keys are rejected.

The application-side endpoint exists at
`POST /api/internal/worker/authorize`. Auth.js uses the original singular
`user`, `account`, `session`, and `verification_token` tables; guests use a
low-privilege encrypted JWT cookie. See [architecture.md](./docs/architecture.md) and the repository's
[`docs/worker-authorization.md`](../docs/worker-authorization.md) for the
authorization and migration details.

`workers_dev` is disabled. Same-domain routes for both URL prefixes must be
configured manually after application origin, database migration, secrets, and
cache behavior are reviewed. New file URLs use the UUID after
`/api/upload/download/`.

## Caching and invalidation

`APR` and `ARC` are published/public states. Other lifecycle states remain
unpublished and are authorized only for permitted owners, reviewers, or
moderators. All file responses use `private, no-store` so publication and
permission changes cannot be hidden by shared-cache responses.

When a resource becomes private, pending, rejected, or redacted, the
application must revoke access in its database before purging the corresponding
Worker URL from Cloudflare's cache. The Worker performs authorization before
each B2 fetch, including every Range request. See
[security.md](./docs/security.md) for cache and purge requirements.

## Manual deployment (not performed)

After the application authorization endpoint, domain, B2 settings, secrets,
same-domain route, and cache behavior are ready:

1. Replace only the documented placeholders in `wrangler.toml`.
2. Set `B2_APPLICATION_KEY` and `VITPREP_AUTHORIZATION_TOKEN` as Wrangler
   secrets using the commands above.
3. Configure routes for both
   `<application-domain>/api/upload/download/*` and
   `<application-domain>/resources/*` in the same zone as the application.
   Review cache rules to ensure they cannot bypass Worker authorization.
4. Configure the B2 bucket's Cache-Control metadata as documented in the
   official sample and review the public/private policy in
   [security.md](./docs/security.md).
5. Run `npx wrangler deploy` manually from this directory.

No deploy or Cloudflare account operation was run for this change.
