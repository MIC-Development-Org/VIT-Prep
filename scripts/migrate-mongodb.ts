import { loadEnvConfig } from '@next/env';
import { MongoClient } from 'mongodb';

loadEnvConfig(process.cwd());

const migrationId = '0001_secondary_resource_indexes';
let migrationStage = 'connect';

async function ensureCollectionExists(
  client: MongoClient,
  databaseName: string,
  collectionName: string,
) {
  const database = client.db(databaseName);
  const collections = await database
    .listCollections({ name: collectionName }, { nameOnly: true })
    .toArray();
  if (collections.length === 0) {
    try {
      await database.createCollection(collectionName);
    } catch (error) {
      if (
        !error ||
        typeof error !== 'object' ||
        !('code' in error) ||
        error.code !== 48
      ) {
        throw error;
      }
    }
  }
}

async function migrate() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not configured.');

  const databaseName = process.env.MONGODB_DATABASE || 'vitprep';
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  try {
    await client.connect();
    const database = client.db(databaseName);

    migrationStage = 'ensure required collections';
    await ensureCollectionExists(client, databaseName, 'resources');
    await ensureCollectionExists(client, databaseName, 'reports');
    await ensureCollectionExists(client, databaseName, 'reviewEvents');
    await ensureCollectionExists(client, databaseName, 'subjects');
    await ensureCollectionExists(client, databaseName, 'schema_migrations');

    migrationStage = 'create resource indexes';
    await database.collection('resources').createIndexes([
      {
        key: { status: 1, visibility: 1, deletedAt: 1, createdAt: -1 },
        name: 'resource_status_visibility_deleted_created',
      },
      {
        key: { uploaderId: 1, deletedAt: 1, createdAt: -1 },
        name: 'resource_owner_deleted_created',
      },
      {
        key: { activeReviewerId: 1, status: 1, currentVersion: 1 },
        name: 'resource_reviewer_status_version',
      },
    ]);
    migrationStage = 'create report indexes';
    await database.collection('reports').createIndexes([
      {
        key: { source: 1, status: 1, createdAt: -1 },
        name: 'report_source_status_created',
      },
      {
        key: { source: 1, resourceId: 1 },
        name: 'report_source_resource',
      },
    ]);
    migrationStage = 'create review-event index';
    await database.collection('reviewEvents').createIndex(
      { source: 1, resourceId: 1, createdAt: -1 },
      { name: 'review_event_source_resource_created' },
    );
    migrationStage = 'create subject index';
    await database.collection('subjects').createIndex(
      { code: 1 },
      { name: 'subject_code' },
    );

    migrationStage = 'record migration';
    await database
      .collection<{
        _id: string;
        appliedAt: string;
        description: string;
      }>('schema_migrations')
      .updateOne(
      { _id: migrationId },
      {
        $setOnInsert: {
          appliedAt: new Date().toISOString(),
          description:
            'Create secondary resource, report, review-event, and subject query indexes.',
        },
      },
      { upsert: true },
      );
    console.log(`MongoDB migration applied: ${migrationId}`);
  } finally {
    await client.close();
  }
}

migrate().catch((error: unknown) => {
  const kind = error instanceof Error ? error.name : 'UnknownError';
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String(error.code)
      : 'n/a';
  const codeName =
    error && typeof error === 'object' && 'codeName' in error
      ? String(error.codeName)
      : 'n/a';
  console.error(
    `MongoDB migration failed during ${migrationStage} (${kind}; code ${code}; ${codeName}); sensitive details withheld.`,
  );
  process.exitCode = 1;
});
