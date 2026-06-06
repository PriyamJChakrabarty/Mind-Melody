import { NextResponse } from 'next/server';
import { neon }         from '@neondatabase/serverless';

const COOKIE = 'mm_session';

// Paths that don't require a valid session
const PUBLIC_PATHS = ['/login', '/signup'];
// API paths that handle their own auth
const AUTH_API     = '/api/auth';

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  // Always allow static assets + auth API
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    pathname.startsWith(AUTH_API)
  ) {
    return NextResponse.next();
  }

  const isPublicPage = PUBLIC_PATHS.some(p => pathname.startsWith(p));
  const sessionId    = request.cookies.get(COOKIE)?.value;

  // ── No cookie at all ──────────────────────────────────────────────────────
  if (!sessionId) {
    if (isPublicPage) return NextResponse.next();
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // ── Validate session in DB ────────────────────────────────────────────────
  try {
    const sql  = neon(process.env.DATABASE_URL);
    const rows = await sql`
      SELECT s.id
      FROM   sessions s
      WHERE  s.id = ${sessionId}
      AND    s.expires_at > NOW()
      LIMIT  1
    `;
    const valid = rows.length > 0;

    if (!valid) {
      // Stale cookie — clear it and send to login
      const res = NextResponse.redirect(new URL('/login', request.url));
      res.cookies.set(COOKIE, '', { maxAge: 0, path: '/' });
      return res;
    }

    // Valid session on a public page → redirect to app root
    if (isPublicPage) {
      return NextResponse.redirect(new URL('/', request.url));
    }

    return NextResponse.next();
  } catch {
    // DB error — don't lock users out, just continue
    return NextResponse.next();
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
