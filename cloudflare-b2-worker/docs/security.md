# Worker security

## Trust boundaries

- B2 remains private. `B2_APPLICATION_KEY` is a Worker secret and is never
  returned to the browser.
- The backend is trusted only over HTTPS and with a server-only
  `VITPREP_AUTHORIZATION_TOKEN`.
- The Worker forwards the browser Cookie only to the configured backend.
- PostgreSQL is authoritative for canonical user identity, current account
  state, resource ownership, approval, visibility, deletion, and object
  mapping.
- The Worker has no database driver, credentials, or query path.

## Request restrictions

- Only `/api/upload/download/<resource-uuid>` and `/resources/<resource-uuid>`
  are delivery paths. Query strings, non-UUID paths, and unsupported methods
  are denied.
- The browser cannot supply an object key, bucket, or upstream URL. Only a
  database-resolved key is signed for B2.
- Only GET and HEAD are accepted; each GET, HEAD, and Range GET triggers a new
  backend authorization.
- Only the `range` request header is forwarded to B2.
- Invalid configuration, backend failures, malformed authorization responses,
  and upstream failures fail closed with generic errors.
- B2 and authorization-service error bodies are not exposed.

## Identity and policy

The backend validates Auth.js database sessions against the canonical `user`
row. Guests use an encrypted Auth.js JWT in an HttpOnly, SameSite=Lax cookie.
For a first-time guest, the backend issues a Secure, host-only cookie that the
Worker relays and marks no-store. An authenticated identity takes precedence;
guest tokens do not carry ownership or permissions into a signed-in account.

Unsigned identity and role headers are ignored. JWT role, scope, ownership,
approval, and permission claims are not authoritative.

- Guests may read only published public resources. Owners, current reviewers,
  moderators, and admins receive only the access allowed by the current
  database policy; unsigned headers and JWT role claims do not grant access.
- `APR` and `ARC` are public states. `DFT`, `PND`, `REJ`, `CHG`, `WDR`, and
  `DEL` are unpublished. Pending, rejected, and changes-requested resources
  are never public.
- Missing, deleted, anonymous, and invalid requests are denied.

## Cache lifecycle

All file responses and authorization responses are `private, no-store`.
Cloudflare cache rules must not bypass the Worker for cached hits.

Revoke access in the database before purging the corresponding URL after an
approval, visibility, or deletion change. No cache-purge endpoint is
implemented. Do not configure bucket-wide public caching for restricted
objects.

## Secrets and local files

- Never place secret values in source, Wrangler variables, tests, or docs.
- Configure `B2_APPLICATION_KEY` and `VITPREP_AUTHORIZATION_TOKEN` as Wrangler
  secrets only when an environment is deliberately configured.
- The tests use synthetic values and do not read environment files or access
  external services.
- `workers_dev` is disabled; the intended routes are the existing
  application-domain `/api/upload/download/*` and `/resources/*` paths. Neither
  route has been configured or deployed.
- Do not run Wrangler account commands, Cloudflare cache purges, or deploy as
  part of local verification.
