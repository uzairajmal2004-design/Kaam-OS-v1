import { isRequestAuthorized } from '@/lib/auth';
import {
  MEMORY_DB_ERROR,
  SetupRequiredError,
  getDueReminders,
  getPktNowIso,
  getRemindersForDevice,
  reminderSummary,
} from '@/lib/memory';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request): Promise<Response> {
  if (!isRequestAuthorized(request)) {
    return json({ error: 'Session khatam ho gaya. Dobara login karein.' }, 401);
  }

  const url = new URL(request.url);
  const dueOnly = url.searchParams.get('due') === '1';

  try {
    const reminders = dueOnly ? await getDueReminders() : await getRemindersForDevice();
    return json({
      ok: true,
      now: new Date().toISOString(),
      now_pkt: getPktNowIso(),
      count: reminders.length,
      reminders: reminders.map(reminderSummary),
    });
  } catch (error) {
    if (error instanceof SetupRequiredError) {
      return json({ ok: false, error: error.message, needs_setup: true }, 503);
    }
    console.error(
      'Reminders GET failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return json({ ok: false, error: MEMORY_DB_ERROR }, 500);
  }
}
