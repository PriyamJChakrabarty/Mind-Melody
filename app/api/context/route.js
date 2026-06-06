/**
 * GET /api/context
 * Returns a compact summary of the user's history for injecting into Groq's system prompt.
 * Includes: recent chat messages, saved playlists, recent schedule.
 */
import { NextResponse }                from 'next/server';
import { db }                          from '@/db';
import { playlists, schedules, scheduleBlocks, chatMessages } from '@/db/schema';
import { eq, desc, and }               from 'drizzle-orm';
import { getSessionUser, COOKIE_NAME } from '@/lib/auth';

export async function GET(request) {
  const user = await getSessionUser(request.cookies.get(COOKIE_NAME)?.value);
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  // Last 20 chat messages (most recent first, then reversed for chronological order)
  const recentChats = await db
    .select({ role: chatMessages.role, content: chatMessages.content, createdAt: chatMessages.createdAt })
    .from(chatMessages)
    .where(eq(chatMessages.userId, user.id))
    .orderBy(desc(chatMessages.createdAt))
    .limit(20);

  // Saved playlists (name + mood label + description, no songs)
  const savedPlaylists = await db
    .select({
      id:          playlists.id,
      name:        playlists.name,
      description: playlists.description,
      moodLabel:   playlists.moodLabel,
      createdAt:   playlists.createdAt,
    })
    .from(playlists)
    .where(eq(playlists.userId, user.id))
    .orderBy(desc(playlists.createdAt))
    .limit(10);

  // Most recent schedule
  const [latestSchedule] = await db
    .select()
    .from(schedules)
    .where(eq(schedules.userId, user.id))
    .orderBy(desc(schedules.createdAt))
    .limit(1);

  let latestBlocks = [];
  if (latestSchedule) {
    latestBlocks = await db
      .select()
      .from(scheduleBlocks)
      .where(eq(scheduleBlocks.scheduleId, latestSchedule.id));
  }

  return NextResponse.json({
    recentChats:    recentChats.reverse(),
    savedPlaylists,
    latestSchedule: latestSchedule ? { ...latestSchedule, blocks: latestBlocks } : null,
  });
}
