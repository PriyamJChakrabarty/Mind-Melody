import { NextResponse }               from 'next/server';
import { compare }                     from 'bcryptjs';
import { db }                          from '@/db';
import { users }                       from '@/db/schema';
import { eq }                          from 'drizzle-orm';
import { createSession, COOKIE_NAME, COOKIE_OPTIONS } from '@/lib/auth';

export async function POST(request) {
  try {
    const { username, password } = await request.json();

    if (!username?.trim() || !password)
      return NextResponse.json({ error: 'Username and password are required' }, { status: 400 });

    // ── Find user ───────────────────────────────────────────────────────────
    const [user] = await db
      .select({ id: users.id, username: users.username, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.username, username.trim().toLowerCase()))
      .limit(1);

    if (!user)
      return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });

    // ── Verify password ─────────────────────────────────────────────────────
    const valid = await compare(password, user.passwordHash);
    if (!valid)
      return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });

    // ── Create session + set cookie ─────────────────────────────────────────
    const sessionId = await createSession(user.id);

    const response = NextResponse.json({ user: { id: user.id, username: user.username } });
    response.cookies.set(COOKIE_NAME, sessionId, COOKIE_OPTIONS);
    return response;

  } catch (err) {
    console.error('[/api/auth/login]', err.message);
    return NextResponse.json({ error: 'Login failed' }, { status: 500 });
  }
}
