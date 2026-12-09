import { NextResponse } from 'next/server';
import { getSecondaryDb } from '@/lib/secondary-backends';
import { connection } from 'next/server';

export async function GET() {
  await connection();
  try {
    const db = await getSecondaryDb();
    const subjects = await db
      .collection('subjects')
      .find({})
      .sort({ code: 1 })
      .toArray();
    return NextResponse.json(subjects, {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('MongoDB subject lookup failed.', error);
    return NextResponse.json(
      { error: 'MongoDB subjects are temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
}
