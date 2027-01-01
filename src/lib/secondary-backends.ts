import 'server-only';

import { MongoClient, type Db } from 'mongodb';
import { Dropbox } from 'dropbox';

let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;

export function secondaryMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI);
}

export async function getSecondaryDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not configured.');
  if (!mongoClient) {
    mongoClient = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
    });
  }
  if (!mongoDb) {
    await mongoClient.connect();
    mongoDb = mongoClient.db(process.env.MONGODB_DATABASE || 'vitprep');
  }
  return mongoDb;
}

export function secondaryDropboxConfigured(): boolean {
  return Boolean(
    process.env.DROPBOX_ACCESS_TOKEN ||
      (process.env.DROPBOX_REFRESH_TOKEN &&
        process.env.DROPBOX_CLIENT_ID &&
        process.env.DROPBOX_CLIENT_SECRET),
  );
}

export function getSecondaryDropbox(): Dropbox {
  const accessToken = process.env.DROPBOX_ACCESS_TOKEN;
  const refreshToken = process.env.DROPBOX_REFRESH_TOKEN;
  const clientId = process.env.DROPBOX_CLIENT_ID;
  const clientSecret = process.env.DROPBOX_CLIENT_SECRET;
  if (accessToken) {
    return new Dropbox({ accessToken });
  }
  if (refreshToken && clientId && clientSecret) {
    return new Dropbox({
      refreshToken,
      clientId,
      clientSecret,
    });
  }
  throw new Error('Dropbox credentials are not configured.');
}

export function secondaryDropboxPath(resourceId: string, fileName: string): string {
  const safeName =
    fileName
      .normalize('NFKC')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 160) || 'resource';
  return `/vitprep/${resourceId}/${safeName}`;
}
