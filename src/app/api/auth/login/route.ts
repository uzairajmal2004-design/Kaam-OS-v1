import {
  SESSION_MAX_AGE,
  checkPassword,
  createSessionToken,
  isSessionConfigured,
} from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FAILURES = 8;
const WINDOW_MS = 15 * 60 * 1000;

type Attempt = { count: number; resetAt: number };
const attempts = new Map<string, Attempt>();

function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim() || 'unknown';
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

function currentAttempt(key: string, now: number): Attempt {
  const existing = attempts.get(key);
  if (!existing || existing.resetAt <= now) {
    const fresh = { count: 0, resetAt: now + WINDOW_MS };
    attempts.set(key, fresh);
    return fresh;
  }
  return existing;
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request): Promise<Response> {
  if (!isSessionConfigured()) {
    return json({ error: 'APP_PASSWORD server par set nahi hai.' }, 503);
  }

  const now = Date.now();
  const key = clientKey(request);
  const attempt = currentAttempt(key, now);
  if (attempt.count >= MAX_FAILURES) {
    return json({ error: 'Bohat zyada ghalat koshishein. 15 minute baad try karein.' }, 429);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Request theek nahi hai.' }, 400);
  }

  const rawPassword =
    body && typeof body === 'object' ? (body as { password?: unknown }).password : undefined;
  if (typeof rawPassword !== 'string' || !rawPassword || rawPassword.length > 500) {
    return json({ error: 'Password likhein.' }, 400);
  }

  const result = checkPassword(rawPassword);
  if (result === null) {
    return json({ error: 'APP_PASSWORD server par set nahi hai.' }, 503);
  }
  if (!result) {
    attempt.count += 1;
    return json({ error: 'Ghalat password.' }, 401);
  }

  attempts.delete(key);
  return json({ ok: true, token: createSessionToken(), expires_in: SESSION_MAX_AGE });
}
