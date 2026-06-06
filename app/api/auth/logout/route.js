import { NextResponse }                      from 'next/server';
import { deleteSession, COOKIE_NAME, COOKIE_OPTIONS } from '@/lib/auth';

export async function POST(request) {
  const sessionId = request.cookies.get(COOKIE_NAME)?.value;
  if (sessionId) await deleteSession(sessionId);

  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_NAME, '', { ...COOKIE_OPTIONS, maxAge: 0 });
  return response;
}
