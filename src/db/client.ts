import 'server-only';

import {
  MongoClient,
  ObjectId,
  type Collection,
  type Db,
  type Filter,
} from 'mongodb';
import {
  COLLECTIONS,
  type AccountDoc,
  type ReputationLogDoc,
  type ResourceCatalogDoc,
  type ResourceFileDoc,
  type ResourceFileVersionDoc,
  type ResourceReportDoc,
  type ResourceReviewAssignmentDoc,
  type ResourceReviewEventDoc,
  type SessionDoc,
  type UserDoc,
  type VerificationTokenDoc,
} from './schema';

const globalForMongo = globalThis as typeof globalThis & {
  _vitprepMongoClientPromise?: Promise<MongoClient>;
  _vitprepMongoIndexesEnsured?: boolean;
};

function getMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not configured.');
  }
  return uri;
}

export function getMongoClient(): Promise<MongoClient> {
  if (!globalForMongo._vitprepMongoClientPromise) {
    const client = new MongoClient(getMongoUri(), {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
    });
    globalForMongo._vitprepMongoClientPromise = client.connect();
  }
  return globalForMongo._vitprepMongoClientPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  const dbName = process.env.MONGODB_DB?.trim() || 'vitprep';
  const db = client.db(dbName);
  if (!globalForMongo._vitprepMongoIndexesEnsured) {
    globalForMongo._vitprepMongoIndexesEnsured = true;
    await ensureIndexes(db).catch((error) => {
      globalForMongo._vitprepMongoIndexesEnsured = false;
      console.error('MongoDB index creation failed.', error);
    });
  }
  return db;
}

async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection(COLLECTIONS.users).createIndex({ email: 1 }, { unique: true }),
    db
      .collection(COLLECTIONS.resourceFiles)
      .createIndex({ id: 1 }, { unique: true }),
    db
      .collection(COLLECTIONS.resourceFiles)
      .createIndex({ objectKey: 1 }, { unique: true }),
    db
      .collection(COLLECTIONS.resourceCatalog)
      .createIndex({ resourceId: 1 }, { unique: true }),
    db
      .collection(COLLECTIONS.resourceFileVersions)
      .createIndex({ resourceId: 1, version: 1 }, { unique: true }),
    db
      .collection(COLLECTIONS.resourceReviewAssignments)
      .createIndex({ id: 1 }, { unique: true }),
    db
      .collection(COLLECTIONS.resourceReviewAssignments)
      .createIndex({ resourceId: 1, assignmentStatus: 1 }),
    db
      .collection(COLLECTIONS.resourceReviewEvents)
      .createIndex({ resourceId: 1, createdAt: -1 }),
    db
      .collection(COLLECTIONS.resourceReports)
      .createIndex({ id: 1 }, { unique: true }),
    db
      .collection(COLLECTIONS.resourceReports)
      .createIndex({ status: 1, createdAt: -1 }),
  ]);
}

export async function getCollections(): Promise<{
  db: Db;
  users: Collection<UserDoc>;
  accounts: Collection<AccountDoc>;
  sessions: Collection<SessionDoc>;
  verificationTokens: Collection<VerificationTokenDoc>;
  reputationLogs: Collection<ReputationLogDoc>;
  resourceFiles: Collection<ResourceFileDoc>;
  resourceFileVersions: Collection<ResourceFileVersionDoc>;
  resourceReviewAssignments: Collection<ResourceReviewAssignmentDoc>;
  resourceReviewEvents: Collection<ResourceReviewEventDoc>;
  resourceReports: Collection<ResourceReportDoc>;
  resourceCatalog: Collection<ResourceCatalogDoc>;
}> {
  const db = await getDb();
  return {
    db,
    users: db.collection<UserDoc>(COLLECTIONS.users),
    accounts: db.collection<AccountDoc>(COLLECTIONS.accounts),
    sessions: db.collection<SessionDoc>(COLLECTIONS.sessions),
    verificationTokens: db.collection<VerificationTokenDoc>(
      COLLECTIONS.verificationTokens,
    ),
    reputationLogs: db.collection<ReputationLogDoc>(COLLECTIONS.reputationLogs),
    resourceFiles: db.collection<ResourceFileDoc>(COLLECTIONS.resourceFiles),
    resourceFileVersions: db.collection<ResourceFileVersionDoc>(
      COLLECTIONS.resourceFileVersions,
    ),
    resourceReviewAssignments: db.collection<ResourceReviewAssignmentDoc>(
      COLLECTIONS.resourceReviewAssignments,
    ),
    resourceReviewEvents: db.collection<ResourceReviewEventDoc>(
      COLLECTIONS.resourceReviewEvents,
    ),
    resourceReports: db.collection<ResourceReportDoc>(
      COLLECTIONS.resourceReports,
    ),
    resourceCatalog: db.collection<ResourceCatalogDoc>(
      COLLECTIONS.resourceCatalog,
    ),
  };
}

export function userIdFilter(userId: string): Filter<UserDoc> {
  if (ObjectId.isValid(userId)) {
    return {
      $or: [{ _id: new ObjectId(userId) }, { id: userId }],
    };
  }
  return { id: userId };
}

export function getCanonicalUserId(user: {
  _id?: ObjectId | string;
  id?: string;
}): string {
  if (user.id) return user.id;
  if (!user._id) return '';
  return typeof user._id === 'string' ? user._id : user._id.toHexString();
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
