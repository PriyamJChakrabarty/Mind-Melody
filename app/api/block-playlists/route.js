import { NextResponse }               from 'next/server';
import { db }                          from '@/db';
import { blockPlaylists, scheduleBlocks, schedules } from '@/db/schema';
import { eq, and }                     from 'drizzle-orm';
import { getSessionUser, COOKIE_NAME } from '@/lib/auth';

// POST /api/block-playlists
// Body: { blockId, category, moodValue, bucket, songs }
// Creates or replaces the playlist for a schedule block.
export async function POST(request) {
  const user = await getSessionUser(request.cookies.get(COOKIE_NAME)?.value);
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  try {
    const { blockId, category, moodValue, bucket, songs } = await request.json();
    if (!blockId) return NextResponse.json({ error: 'blockId required' }, { status: 400 });

    // Verify ownership: block → schedule → user
    const [block] = await db
      .select({ scheduleId: scheduleBlocks.scheduleId })
      .from(scheduleBlocks)
      .where(eq(scheduleBlocks.id, blockId))
      .limit(1);

    if (!block) return NextResponse.json({ error: 'Block not found' }, { status: 404 });

    const [schedule] = await db
      .select({ id: schedules.id })
      .from(schedules)
      .where(and(eq(schedules.id, block.scheduleId), eq(schedules.userId, user.id)))
      .limit(1);

    if (!schedule) return NextResponse.json({ error: 'Not authorized' }, { status: 403 });

    const songsJson = JSON.stringify(songs || []);
    const mv = moodValue != null ? String(moodValue) : null;

    // Upsert: delete any existing entry then insert fresh
    await db.delete(blockPlaylists).where(eq(blockPlaylists.blockId, blockId));
    const [created] = await db
      .insert(blockPlaylists)
      .values({ blockId, category, moodValue: mv, bucket, songsJson })
      .returning();

    return NextResponse.json({ blockPlaylist: created }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/block-playlists]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
