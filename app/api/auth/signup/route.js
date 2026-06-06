import { NextResponse }               from 'next/server';
import { hash }                        from 'bcryptjs';
import { db }                          from '@/db';
import { users }                       from '@/db/schema';
import { eq }                          from 'drizzle-orm';
import { createSession, COOKIE_NAME, COOKIE_OPTIONS } from '@/lib/auth';

export async function POST(request) {
  try {
    const { username, password } = await request.json();

    // ── Validation ──────────────────────────────────────────────────────────
    if (!username?.trim() || !password)
      return NextResponse.json({ error: 'Username and password are required' }, { status: 400 });

    if (username.trim().length < 3)
      return NextResponse.json({ error: 'Username must be at least 3 characters' }, { status: 400 });

    if (password.length < 6)
      return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 });

    const clean = username.trim().toLowerCase();

    // ── Check existing user ─────────────────────────────────────────────────
    const existing = await db.select({ id: users.id }).from(users)
      .where(eq(users.username, clean)).limit(1);

    if (existing.length > 0)
      return NextResponse.json({ error: 'Username already taken' }, { status: 409 });

    // ── Create user ─────────────────────────────────────────────────────────
    const passwordHash = await hash(password, 12);
    const [user]       = await db.insert(users)
      .values({ username: clean, passwordHash })
      .returning({ id: users.id, username: users.username });

    // ── Create session + set cookie ─────────────────────────────────────────
    const sessionId = await createSession(user.id);

    const response = NextResponse.json({ user: { id: user.id, username: user.username } }, { status: 201 });
    response.cookies.set(COOKIE_NAME, sessionId, COOKIE_OPTIONS);
    return response;

  } catch (err) {
    console.error('[/api/auth/signup]', err.message);
    return NextResponse.json({ error: 'Signup failed' }, { status: 500 });
  }
}
