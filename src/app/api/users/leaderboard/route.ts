import { NextResponse } from 'next/server';
import { getTopContributors } from '@/lib/users';

/**
 * GET /api/users/leaderboard
 * Returns top student contributors sorted by reputation points
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limitParam = Number(searchParams.get('limit') || '10');
  const limit = Math.min(Math.max(1, isNaN(limitParam) ? 10 : limitParam), 50);

  try {
    const contributors = await getTopContributors(limit);
    return NextResponse.json({
      leaderboard: contributors.map((c, index) => ({
        rank: index + 1,
        id: c.id,
        name: c.name,
        regNo: c.regNo,
        department: c.department,
        role: c.role,
        reputation: c.reputation,
        isVerified: c.isVerified,
        image: c.image,
      })),
    });
  } catch (error) {
    console.error('Failed to fetch leaderboard:', error);
    return NextResponse.json({ error: 'Failed to fetch contributor leaderboard.' }, { status: 500 });
  }
}
