import { SESSION_MAX_AGE, createSessionToken, isLoggedIn } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(): Promise<Response> {
  if (!(await isLoggedIn())) {
    return json({ error: 'Session khatam ho gaya. Dobara login karein.' }, 401);
  }

  return json({
    ok: true,
    token: createSessionToken(),
    expires_in: SESSION_MAX_AGE,
  });
}
