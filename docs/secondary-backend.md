# MongoDB resource and storage backends

The application uses MongoDB for Auth.js identities, sessions, and resource
metadata. B2 remains the primary binary store; Dropbox is an additional
binary-storage path whose resource metadata is held in MongoDB.

## Availability

| Component | Primary source | Additional source |
|---|---|---|
| Metadata | MongoDB | MongoDB |
| File storage | B2 | Dropbox |
| Authentication | Auth.js / MongoDB database sessions | Existing Auth.js / MongoDB database sessions |
| Authorization | MongoDB identity and resource checks | Existing identity with secondary-resource checks |
| MongoDB outage | Authentication and resource operations unavailable | Authenticated operations unavailable |
| Storage isolation | B2 | Dropbox |

Authentication and authorization use the current MongoDB-backed Auth.js
identity. Secondary operations never trust a user ID or role supplied by the
browser. If MongoDB is unavailable, authenticated operations fail; there is no
fallback identity, role, or unauthenticated access to private resources.

The Cloudflare Worker authorizes primary B2 delivery through the
MongoDB-backed application endpoint. Dropbox delivery is handled by the
secondary Next.js routes and is not sent through the Worker.

## Resource model

Resources use explicit source identifiers:

- `mongodb-b2`: MongoDB metadata and B2 object storage
- `mongodb-dropbox`: MongoDB metadata and Dropbox object storage

Legacy `s3` and `postgres-b2` tags are accepted when reading older resource
records and are treated as the primary MongoDB + B2 source. Static demo file
records are no longer loaded into the catalog; old demo identifiers are not
resolved as MongoDB resources, and demo MEGA links are not converted into
Dropbox resources.

The UI loads the primary and Dropbox catalogs independently. A failure from one
catalog does not remove resources already loaded from the other.

## Server routes

- `GET /api/resources`: primary MongoDB/B2 catalog
- `POST /api/upload/file`: primary MongoDB/B2 upload
- `GET /api/mongodb-dropbox/resources`: MongoDB/Dropbox catalog
- `POST /api/mongodb-dropbox/upload`: MongoDB/Dropbox upload
- `GET|HEAD /api/resources/<uuid>/file`: Dropbox preview/download
- `POST /api/mongodb-dropbox/resources/<uuid>/file`: Dropbox file replacement
- `/api/mongodb-dropbox/resources/<uuid>`: secondary lifecycle transitions
- `/api/mongodb-dropbox/resources/<uuid>/reports`: secondary reports
- `/api/mongodb-dropbox/reports/<id>`: secondary report moderation

## Configuration and indexes

The application reads these server-only variables:

```text
MONGODB_URI=
MONGODB_DB=vitprep
MONGODB_DATABASE=vitprep

# Prefer an access token for simple deployments, or configure all refresh
# credentials to allow automatic token refresh.
DROPBOX_ACCESS_TOKEN=
DROPBOX_REFRESH_TOKEN=
DROPBOX_CLIENT_ID=
DROPBOX_CLIENT_SECRET=
```

`MONGODB_DB` selects Auth.js and primary resource collections;
`MONGODB_DATABASE` selects the secondary resource collections. They may refer
to the same database. Configure them in the root `.env` for local development
and in the deployment platform's secret store for production. Do not prefix
them with `NEXT_PUBLIC_`.

The primary application creates its required indexes when connecting to
MongoDB. Apply the secondary collection and index setup with:

```sh
npm run db:migrate:mongodb
```

This idempotent task creates secondary resource, report, review-event, subject,
and migration-history collections and indexes. It does not import historical
PostgreSQL rows or migrate PostgreSQL sessions.

For the temporary Dropbox PYQ test fixtures, the owner/status preparation
script matches PDF basenames from
`.tmp/mic-pyqs-import/downloaded_pdfs` against active `mongodb-dropbox`
resources. It resolves `system@vitprep.mic.org` in the primary users
collection, creating an enabled `contributor` user named `Internal System
Service` if absent, then sets matching resource ownership and approval metadata
in the secondary database. The user record has no linked authentication
provider or session; the script does not make this service email sign-in
capable. It does not modify or delete Dropbox files. Run it first as a
read-only dry run, then explicitly confirm test-database writes:

```sh
npm run db:test:prepare-dropbox-pyqs
npm run db:test:prepare-dropbox-pyqs -- --apply --confirm-test-db
```

Unmatched local PDFs are reported and left unchanged; ambiguous filename
matches or resources already withdrawn, archived, or deleted stop the run.

Run the live secondary API test while the local Next.js server is running:

```sh
npm run test:secondary-integration
```

The test inserts temporary Auth.js-compatible users and sessions in MongoDB,
exercises the authenticated upload/catalog/file APIs, and removes its test
users, sessions, resource, and Dropbox file. It requires `MONGODB_URI`,
`DROPBOX_ACCESS_TOKEN`, and a running local app.

MongoDB and Dropbox credentials may be absent in local development. In that
case, the application reports explicit service-unavailable or
not-configured errors for affected operations.
