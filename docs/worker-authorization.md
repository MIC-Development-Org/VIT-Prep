# Worker authorization integration

## Status and boundaries

The Next.js app now provides Auth.js Google sessions, PostgreSQL-backed users
and sessions, a resource-file registry, and a private Worker authorization
endpoint. The Worker still requires its own B2 configuration and two
server-only credentials before it can retrieve files.

The current app UI and catalog are mock data. There is not yet a production
upload/completion or moderation workflow that writes `resource_files` records.
Consequently, a Worker URL only resolves after a trusted backend workflow
creates a registry row and sets its status/visibility. Existing URLs and the
mock catalog have not been changed.

## Authentication

Auth.js uses database sessions and the Google provider. Sign-in is accepted
only when Google reports `email_verified: true` and the address ends in
`@vitstudent.ac.in` or `@vit.ac.in`. The database assigns every new account the
`student` role. Email addresses never automatically grant contributor,
moderator, or administrator access. The endpoint does not grant special
resource permissions to those elevated roles.

Configure these server-side names in the application environment:

- `DATABASE_URL`: PostgreSQL connection.
- `AUTH_SECRET`: required Auth.js secret; there is no fallback.
- `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`: Google OAuth credentials.
- `WORKER_AUTH_TOKEN`: a random service credential of at least 32 characters.
  Configure the same value as the Worker secret
  `VITPREP_AUTHORIZATION_TOKEN`.

The endpoint accepts the browser's Auth.js session cookie forwarded by the
Worker. Auth.js cookies are host-only by default: a same-site but different
Worker subdomain will not receive the app cookie. Prefer routing `/resources/*`
through the app's origin to the Worker. Only configure a parent-domain cookie
after reviewing the broader subdomain trust boundary. The endpoint ignores
user ID, role, owner, and permission headers from callers.

## Endpoint contract

`POST /api/internal/worker/authorize` accepts only JSON with exactly:

```json
{
  "resourceId": "resource UUID",
  "operation": "file-delivery",
  "method": "GET"
}
```

`method` may be `GET` or `HEAD`. The Worker authenticates using
`Authorization: Bearer <service token>` and forwards the user's Cookie
header. Both are required for private resource access; public approved
resources may be requested as a guest.

Successful responses are `200`, `Cache-Control: no-store`, and contain only:

```json
{
  "authorized": true,
  "resourceId": "resource UUID",
  "objectKey": "uploads/<generated-key>",
  "contentType": "application/pdf",
  "contentLength": 1234,
  "status": "APPROVED",
  "visibility": "PUBLIC",
  "cacheClassification": "PUBLIC"
}
```

The object key and metadata are selected from `resource_files` using the UUID.
The request cannot supply a key, bucket, path, or upstream URL. Unauthorized
and missing resources both receive an empty, non-cacheable `404`; invalid
requests receive `400`, invalid service credentials `401`, and configuration
or dependency failures `503`.

## Current database policy

`resource_files.visibility` is separate from moderation `status` and defaults
to `PRIVATE`. Existing-resource migration defaults are private. The endpoint
uses current user and resource rows on each call:

- `APPROVED` + `PUBLIC`: guest or enabled authenticated user may read.
- `APPROVED` + `PRIVATE`: only the enabled authenticated uploader may read.
- `PENDING`, `CHANGES_REQUESTED`, `REJECTED`, deleted, missing, or invalid:
  denied. No owner/moderator exception is inferred for these states.
- Moderator/admin roles do not bypass private ownership because this branch
  has no established backend moderation authorization policy.

No client-provided role or JWT authorization claim is used. A session supplies
only an identity; the database confirms that user is active and resource
authorization uses current database state.

## Range, HEAD, and cache behavior

The Worker independently calls this endpoint for every GET, HEAD, and Range
request before B2 retrieval. It uses only the returned object key, preserves
Backblaze Signature V4 signing, forwards/signed `range`, preserves valid `206`
and `416` metadata, and keeps the bounded large-file retry behavior. Private
responses use `private, no-store`; authorization responses are never cached.
Only approved/public responses are classified as public-cacheable.

When status, visibility, content, or deletion changes, the application must
update the database before purging the corresponding Worker URL from Cloudflare
cache. No Cloudflare cache purge client, credentials, or resource moderation
routes exist in this branch, so cache purge integration remains unimplemented.
Ensure Cloudflare cache rules cannot bypass Worker authorization. Existing
mock resource URLs are not routed through this Worker.

## Migration and local checks

The schema and SQL migration are under `src/db/schema.ts` and
`drizzle/0000_auth_resource_registry.sql`. The migration creates Auth.js
identity/session tables and `resource_files`; it does not migrate or publish
mock resources or modify production data. Review and apply it to a development
database with `npm run db:migrate` after configuring `DATABASE_URL`, before
exercising real sign-in or resource delivery. The migration is not run by
tests.

Run tests and static checks without a database or Cloudflare account:

```sh
npm run test:authorization
npm run lint
npx tsc --noEmit
cd cloudflare-b2-worker
npm run check
```

No environment files or values are needed for these mocked tests. Do not run
production migrations, set secrets, purge caches, or deploy as part of local
verification.
