import { db }        from '@/db';
import { sessions, users } from '@/db/schema';
import { eq, and, gt }     from 'drizzle-orm';
import { randomBytes }     from 'crypto';

const SESSION_DAYS = 7;
export const COOKIE_NAME = 'mm_session';

export const COOKIE_OPTIONS = {
  httpOnly: true,
  secure:   process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path:     '/',
  maxAge:   SESSION_DAYS * 24 * 60 * 60,
};

// ── Session CRUD ──────────────────────────────────────────────────────────────

export async function createSession(userId) {
  const id        = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({ id, userId, expiresAt });
  return id;
}

export async function getSessionUser(sessionId) {
  if (!sessionId) return null;

  const rows = await db
    .select({
      id:       users.id,
      username: users.username,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(
      eq(sessions.id, sessionId),
      gt(sessions.expiresAt, new Date()),
    ))
    .limit(1);

  return rows[0] ?? null;
}

export async function deleteSession(sessionId) {
  if (!sessionId) return;
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}
