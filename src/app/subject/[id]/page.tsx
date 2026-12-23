import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { INITIAL_SUBJECTS } from '@/data/mockData';

type PageProps = {
  params: Promise<{ id: string }>;
};

async function SubjectContent({ params }: PageProps) {
  const { id } = await params;
  const subject = INITIAL_SUBJECTS.find(
    (candidate) =>
      candidate.id.toLowerCase() === id.toLowerCase() ||
      candidate.code.toLowerCase() === id.toLowerCase(),
  );
  if (!subject) notFound();

  const canonicalCode = subject.code.toUpperCase();
  if (id !== canonicalCode) {
    redirect(`/subject/${encodeURIComponent(canonicalCode)}`);
  }

  return <AppShell key={subject.id} initialSubject={subject} />;
}

export default function SubjectPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] p-4 text-sm text-[var(--text-sub)]">
          Loading course…
        </main>
      }
    >
      <SubjectContent params={params} />
    </Suspense>
  );
}
