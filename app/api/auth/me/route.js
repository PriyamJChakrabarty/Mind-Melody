import { NextResponse }              from 'next/server';
import { getSessionUser, COOKIE_NAME } from '@/lib/auth';

export async function GET(request) {
  const sessionId = request.cookies.get(COOKIE_NAME)?.value;
  const user      = await getSessionUser(sessionId);

  if (!user)
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  return NextResponse.json({ user });
}
