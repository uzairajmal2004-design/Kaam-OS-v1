import { isRequestAuthorized } from '@/lib/auth';
import { isRavaluxeSetupError, ravaluxeFriendlyError, RAVALUXE_SETUP_ERROR } from '@/lib/ravaluxe/db';
import { getIntegrationStatus } from '@/lib/ravaluxe/integrations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request): Promise<Response> {
  if (!isRequestAuthorized(request)) return json({ ok: false, error: 'Session khatam ho gaya. Dobara login karein.' }, 401);
  try {
    const data = await getIntegrationStatus();
    return json({ ok: true, data });
  } catch (error) {
    if (isRavaluxeSetupError(error)) {
      return json({ ok: false, error: RAVALUXE_SETUP_ERROR, needsSetup: true }, 503);
    }
    console.error('Ravaluxe integrations check failed:', error instanceof Error ? error.message : 'unknown error');
    return json({ ok: false, error: ravaluxeFriendlyError(error) }, 500);
  }
}
