import { isRequestAuthorized } from '@/lib/auth';
import { executeRavaluxeAction } from '@/lib/ravaluxe/actions';
import {
  RAVALUXE_DB_ERROR,
  RAVALUXE_SETUP_ERROR,
  getRavaluxeBootstrap,
  isRavaluxeSetupError,
} from '@/lib/ravaluxe/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

const AUTH_ERROR = 'Session khatam ho gaya. Dobara login karein.';

export async function GET(request: Request): Promise<Response> {
  if (!isRequestAuthorized(request)) return json({ ok: false, error: AUTH_ERROR }, 401);

  try {
    const data = await getRavaluxeBootstrap();
    return json({ ok: true, data });
  } catch (error) {
    if (isRavaluxeSetupError(error)) {
      return json({ ok: false, error: RAVALUXE_SETUP_ERROR, needsSetup: true }, 503);
    }
    console.error('Ravaluxe load failed:', error instanceof Error ? error.message : 'unknown error');
    return json({ ok: false, error: RAVALUXE_DB_ERROR }, 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!isRequestAuthorized(request)) return json({ ok: false, error: AUTH_ERROR }, 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Request sahi nahi hai.' }, 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ ok: false, error: 'Request sahi nahi hai.' }, 400);
  }
  const { action, payload } = body as { action?: unknown; payload?: unknown };
  if (typeof action !== 'string' || !action.trim()) {
    return json({ ok: false, error: 'Action missing hai.' }, 400);
  }
  const safePayload =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};

  const result = await executeRavaluxeAction(action, safePayload);
  const status = result.ok ? 200 : result.needsSetup ? 503 : 400;
  return json(result, status);
}
