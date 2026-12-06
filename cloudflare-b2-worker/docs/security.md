# Worker security

## Trust boundaries

- B2 remains private. `B2_APPLICATION_KEY` is a Worker secret and is never
  returned to the browser.
- The backend is trusted only over HTTPS and with a server-only
  `VITPREP_AUTHORIZATION_TOKEN`.
- The Worker forwards the browser Cookie only to the configured backend or
  application origin. Client authorization headers are not forwarded in the
  legacy-download fallback.
- PostgreSQL is the authority for canonical user identity, current account
  state, upload ownership, approval, visibility, deletion, and object mapping.
- The Worker has no database driver, database credentials, or query path.

## Request restrictions

- UUID resources use only `/api/upload/download/<resource-uuid>` or the
  existing `/resources/<resource-uuid>` alias; query strings and other Worker
  paths are denied.
- The client cannot supply an object key, bucket, or upstream URL to the UUID
  delivery path. Only a database-resolved key is signed for B2.
- Legacy non-UUID download URLs are forwarded to the configured application
  origin and checked by the authenticated application download route. The
  Worker does not turn the legacy suffix into a B2 key.
- Only GET and HEAD are accepted by the Worker; each Range request is a GET
  and triggers a new backend authorization.
- Only the `range` request header is forwarded to B2.
- Invalid configuration, backend failures, malformed authorization responses,
  and upstream failures fail closed with generic errors.
- B2 and authorization-service error bodies are not exposed.

## Identity and policy

The backend validates Auth.js database sessions against the canonical
`users` row. Guests use an encrypted Auth.js JWT in an HttpOnly, SameSite=Lax
cookie. For a first-time guest, the Worker relays only this validated,
Secure, host-only cookie from the HTTPS backend and marks that response
private/no-store. An authenticated identity takes precedence; a guest token
does not carry ownership or permissions into a signed-in account.

Unsigned `x-user-id` and role headers are ignored. JWT role, scope, ownership,
approval, and permission claims are not authoritative. Current upload data
comes from `upload_records`.

- Approved/public resources may be read by guests and valid users.
- Approved/private resources may be read only by their enabled uploader.
- Pending, changes-requested, rejected, deleted, missing, and invalid
  resources are denied.
- Moderator/admin roles do not bypass private ownership.

## Cache lifecycle

Only approved/public resources receive shared-cache headers. Private responses
are `private, no-store`; private B2 fetches request a zero-second cache TTL.
Authorization responses are no-store. Cloudflare cache rules must not bypass
the Worker for cached hits.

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
- `workers_dev` is disabled; the intended route is the existing
  application-domain `/api/upload/download/*` path plus the compatible
  `/resources/*` path. Neither route has been configured or deployed.
- Do not run Wrangler account commands, Cloudflare cache purges, or deploy as
  part of local verification.
