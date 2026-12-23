import 'server-only';

import { Suspense } from 'react';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';
import { getCollections } from '@/db/client';
import { getSecondaryDb } from '@/lib/secondary-backends';
import { isResourceId } from '@/lib/resource-url';
import type { SecondaryResourceRecord } from '@/lib/secondary-resource-types';
import { PdfResourcePageClient } from './PdfResourcePageClient';

type PageProps = {
  params: Promise<{ resourceId: string }>;
};

async function findResourceSource(
  resourceId: string,
): Promise<'mongodb-b2' | 'mongodb-dropbox'> {
  let lookupError: unknown = null;
  try {
    const { resourceFiles } = await getCollections();
    const b2Record = await resourceFiles.findOne({
      id: resourceId,
      deletedAt: null,
      status: { $ne: 'DEL' },
    });
    if (b2Record) return 'mongodb-b2';
  } catch (error) {
    lookupError = error;
    console.error('PDF source lookup in the primary database failed.', error);
  }

  try {
    const db = await getSecondaryDb();
    const dropboxRecord = await db
      .collection<SecondaryResourceRecord>('resources')
      .findOne({
        _id: resourceId,
        deletedAt: null,
        status: { $ne: 'DEL' },
      });
    if (dropboxRecord) return 'mongodb-dropbox';
  } catch (error) {
    lookupError ??= error;
    console.error('PDF source lookup in MongoDB + Dropbox failed.', error);
  }

  if (lookupError) {
    throw new Error('Unable to determine the PDF resource source.', {
      cause: lookupError,
    });
  }
  notFound();
}

async function PdfResourceContent({ params }: PageProps) {
  await connection();
  const { resourceId } = await params;
  if (!isResourceId(resourceId)) notFound();
  const source = await findResourceSource(resourceId.toLowerCase());
  return (
    <PdfResourcePageClient
      resourceId={resourceId.toLowerCase()}
      source={source}
    />
  );
}

export default function PdfResourcePage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] p-4 text-sm text-[var(--text-sub)]">
          Loading PDF…
        </main>
      }
    >
      <PdfResourceContent params={params} />
    </Suspense>
  );
}
