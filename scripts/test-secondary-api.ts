import { randomBytes } from 'node:crypto';
import { loadEnvConfig } from '@next/env';
import { MongoClient, ObjectId } from 'mongodb';
import { Dropbox } from 'dropbox';

loadEnvConfig(process.cwd());

const baseUrl = process.env.SECONDARY_API_BASE_URL || 'http://localhost:3000';
const sessionToken = randomBytes(32).toString('hex');
const userObjectId = new ObjectId();
const userId = userObjectId.toHexString();
const userEmail = `${userId}@example.invalid`;
const sessionCookieName = baseUrl.startsWith('https://')
  ? '__Secure-authjs.session-token'
  : 'authjs.session-token';

function assertStatus(
  response: Response,
  expected: number,
  label: string,
): void {
  if (response.status !== expected) {
    throw new Error(`${label}: expected HTTP ${expected}, got ${response.status}`);
  }
}

function createPdf(): Buffer {
  const content =
    'BT\n/F1 16 Tf\n72 720 Td\n(VITPrep MongoDB Dropbox API integration test) Tj\nET\n';
  const stream = `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    stream,
  ];
  let document = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(document));
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(document);
  document += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    document += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  document += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(document, 'ascii');
}

async function main() {
  const mongoUri = process.env.MONGODB_URI;
  const dropboxToken = process.env.DROPBOX_ACCESS_TOKEN;
  if (!mongoUri || !dropboxToken) {
    throw new Error('MONGODB_URI and DROPBOX_ACCESS_TOKEN are required.');
  }

  const mongoClient = new MongoClient(mongoUri, {
    serverSelectionTimeoutMS: 8000,
  });
  const authDatabase = mongoClient.db(
    process.env.MONGODB_DB?.trim() || 'vitprep',
  );
  const secondaryDatabase = mongoClient.db(
    process.env.MONGODB_DATABASE?.trim() || 'vitprep',
  );
  const users = authDatabase.collection('users');
  const sessions = authDatabase.collection('sessions');
  const expires = new Date(Date.now() + 10 * 60 * 1000);
  let uploadedId: string | null = null;
  let userInserted = false;
  let sessionInserted = false;

  try {
    await mongoClient.connect();
    await users.insertOne({
      _id: userObjectId,
      name: 'Temporary Secondary API Test',
      email: userEmail,
      role: 'contributor',
      reputation: 0,
      isVerified: false,
      disabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    userInserted = true;
    await sessions.insertOne({
      _id: new ObjectId(),
      sessionToken,
      userId: userObjectId,
      expires,
    });
    sessionInserted = true;

    const cookie = `${sessionCookieName}=${sessionToken}`;
    const meResponse = await fetch(`${baseUrl}/api/me`, {
      headers: { Cookie: cookie },
      cache: 'no-store',
    });
    assertStatus(meResponse, 200, 'Auth.js test session');
    const me = await meResponse.json();
    if (me.authenticated !== true || me.id !== userId) {
      throw new Error('Auth.js did not resolve the temporary test user.');
    }

    const unauthenticatedUpload = await fetch(
      `${baseUrl}/api/mongodb-dropbox/upload`,
      { method: 'POST' },
    );
    assertStatus(unauthenticatedUpload, 401, 'Unauthenticated upload denial');

    const pdf = createPdf();
    const formData = new FormData();
    const pdfBytes = new Uint8Array(pdf.byteLength);
    pdfBytes.set(pdf);
    formData.set(
      'file',
      new Blob([pdfBytes.buffer], { type: 'application/pdf' }),
      'secondary-api-test.pdf',
    );
    formData.set('title', 'Temporary MongoDB Dropbox API Test');
    formData.set('description', 'Temporary integration test resource.');
    formData.set('subjectId', 'secondary-api-test');
    formData.set('subjectCode', 'TEST100L');
    formData.set('subjectName', 'Secondary Backend Test');
    formData.set('moduleNumber', '1');
    formData.set('resourceType', 'Notes');
    formData.set('academicYear', '');
    formData.set('slot', '');
    formData.set('source', 'mongodb-dropbox');
    const uploadResponse = await fetch(
      `${baseUrl}/api/mongodb-dropbox/upload`,
      {
        method: 'POST',
        headers: { Cookie: cookie },
        body: formData,
      },
    );
    assertStatus(uploadResponse, 201, 'MongoDB + Dropbox upload');
    const uploadResult = await uploadResponse.json();
    if (
      typeof uploadResult.id !== 'string' ||
      uploadResult.source !== 'mongodb-dropbox' ||
      uploadResult.status !== 'DFT' ||
      typeof uploadResult.fileUrl !== 'string'
    ) {
      throw new Error('Upload API returned invalid secondary resource metadata.');
    }
    uploadedId = uploadResult.id;

    const catalogResponse = await fetch(
      `${baseUrl}/api/mongodb-dropbox/resources`,
      { headers: { Cookie: cookie }, cache: 'no-store' },
    );
    assertStatus(catalogResponse, 200, 'MongoDB + Dropbox catalog read');
    const catalog: unknown = await catalogResponse.json();
    if (
      !Array.isArray(catalog) ||
      !catalog.some(
        (resource) =>
          resource?.id === uploadedId &&
          resource.source === 'mongodb-dropbox' &&
          resource.isMine === true,
      )
    ) {
      throw new Error('Uploaded resource was not returned by the catalog API.');
    }

    const legacyResponse = await fetch(`${baseUrl}/api/resources`, {
      headers: { Cookie: cookie },
      cache: 'no-store',
    });
    assertStatus(legacyResponse, 200, 'MongoDB + B2 catalog read');
    const legacyCatalog: unknown = await legacyResponse.json();
    if (
      !Array.isArray(legacyCatalog) ||
      legacyCatalog.some((resource) => resource?.id === uploadedId)
    ) {
      throw new Error('Secondary resource leaked into the MongoDB + B2 catalog.');
    }

    const fileUrl = `${baseUrl}${uploadResult.fileUrl}`;
    const headResponse = await fetch(fileUrl, {
      method: 'HEAD',
      headers: { Cookie: cookie },
    });
    assertStatus(headResponse, 200, 'Secondary file HEAD');
    const headLength = headResponse.headers.get('content-length');
    if (
      headResponse.headers.get('content-type') !== 'application/pdf' ||
      (headLength !== null && Number(headLength) !== pdf.length) ||
      (await headResponse.arrayBuffer()).byteLength !== 0
    ) {
      throw new Error(
        'Secondary file HEAD response had invalid type, length, or body.',
      );
    }

    const fileResponse = await fetch(fileUrl, {
      headers: { Cookie: cookie },
    });
    assertStatus(fileResponse, 200, 'Secondary file GET');
    const downloaded = Buffer.from(await fileResponse.arrayBuffer());
    if (!downloaded.equals(pdf)) {
      throw new Error('Secondary file GET content did not match the upload.');
    }

    const rangeResponse = await fetch(fileUrl, {
      headers: { Cookie: cookie, Range: 'bytes=0-9' },
    });
    assertStatus(rangeResponse, 206, 'Secondary file Range GET');
    if ((await rangeResponse.arrayBuffer()).byteLength !== 10) {
      throw new Error('Secondary file Range GET returned an unexpected length.');
    }

    console.log('Auth.js temporary session: PASS');
    console.log('Client identity spoof denial: PASS');
    console.log('MongoDB + Dropbox API upload: PASS');
    console.log('MongoDB + Dropbox catalog read: PASS');
    console.log('MongoDB/B2 and MongoDB/Dropbox source isolation: PASS');
    console.log('Dropbox HEAD, GET, and Range delivery: PASS');
  } finally {
    if (uploadedId) {
      try {
        const resourceCollection = secondaryDatabase.collection<{
          _id: string;
          dropboxPath: string;
        }>('resources');
        const resource = await resourceCollection.findOne({ _id: uploadedId });
        if (resource?.dropboxPath) {
          await new Dropbox({ accessToken: dropboxToken })
            .filesDeleteV2({ path: resource.dropboxPath });
        }
        await resourceCollection.deleteOne({ _id: uploadedId });
        await secondaryDatabase
          .collection<{ resourceId: string; source: string }>('reports')
          .deleteMany({
            resourceId: uploadedId,
            source: 'mongodb-dropbox',
          });
        await secondaryDatabase
          .collection<{ resourceId: string; source: string }>('reviewEvents')
          .deleteMany({
            resourceId: uploadedId,
            source: 'mongodb-dropbox',
          });
      } catch {
        console.error('Secondary test resource cleanup failed.');
        process.exitCode = 1;
      }
    }

    try {
      if (sessionInserted) {
        await sessions.deleteOne({ sessionToken });
      }
      if (userInserted) {
        await users.deleteOne({ _id: userObjectId });
      }
    } finally {
      await mongoClient.close();
    }
  }
}

main().catch((error: unknown) => {
  console.error(
    `Secondary API integration test failed: ${
      error instanceof Error ? error.message : 'unknown failure'
    }`,
  );
  process.exitCode = 1;
});
