# Worker security

## Trust boundaries

- B2 is private. The Worker signs upstream requests using `B2_APPLICATION_KEY`;
  that value is a Wrangler secret and is never returned to the browser.
- The application authorization service is trusted only over HTTPS and with a
  server-only `VITPREP_AUTHORIZATION_TOKEN`.
- The Worker forwards the browser Cookie only to that configured application
  service. It never uses JWT role claims or client-provided permissions.
- The application must resolve current roles, ownership, approval, visibility,
  and object keys from its database for every request. A valid identity token
  alone is insufficient.

## Request restrictions

- Only GET and HEAD are accepted.
- The only public-facing path shape is `/resources/<UUID>`.
- Query strings, bucket names, and B2 object keys supplied by a client are
  rejected or ignored; only the database-resolved key is used.
- The fixed bucket must be configured; `$path` and `$host` bucket routing are
  not used.
- Bucket listing and Rclone compatibility are disabled.
- Only `range` is forwarded and included in the upstream signature.
- Invalid configuration, authorization-service failure, and malformed
  authorization responses fail closed with generic, non-cacheable errors.
- Upstream error bodies and authorization-service details are not exposed.

## Resource policy

The Worker grants shared-cache eligibility only when the trusted application
response says both `status: "APPROVED"` and `visibility: "PUBLIC"`. Private
resources use `private, no-store` and a zero-second upstream cache TTL.
Pending, changes-requested, rejected, and deleted resources are never
classified as public-cacheable.
Redacted resources are denied regardless of the response's authorization
flag.

The application denies private access to guests and non-owners, and denies all
non-approved/deleted resources. Current moderator/admin roles do not bypass
private ownership. The Worker independently validates approval and
cache-classification metadata and never shared-caches private responses.

## Secrets and local files

- Do not add secret values to `wrangler.toml`, source, docs, or tests.
- Store `B2_APPLICATION_KEY` and `VITPREP_AUTHORIZATION_TOKEN` as Wrangler
  secrets only when manually configuring a development or production Worker.
- `.dev.vars`, `.env`, `.env.*`, `.wrangler/`, `node_modules/`, and test/build
  artifacts are ignored.
- The tests pass explicit synthetic values to the Worker. They do not read
  process environment variables or local secret files.
- Never run `wrangler deploy`, `wrangler secret list`, or Cloudflare account
  commands as part of local verification.

## Caching and revocation

Every request, including each PDF Range request, performs a fresh application
authorization before any B2 fetch. Cloudflare cache rules must not bypass the
Worker for a cache hit. Private responses are marked `no-store`.

On a visibility, approval, or redaction change, the application must first
update the database, then purge the resource's stable Worker URL through the
Cloudflare cache purge API. Use a server-only token in the application and
never expose that token to this Worker or the browser. The URL and purge
integration remain deployment-specific and are not configured here.

Do not enable bucket-wide public Cache-Control or public CDN routes for
restricted resources until the complete application authorization and cache
invalidation path has been tested. B2 bucket settings and production caches
were not changed by this task.
