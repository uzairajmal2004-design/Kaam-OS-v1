import { isRequestAuthorized } from '@/lib/auth';
import {
  MEMORY_DB_ERROR,
  SetupRequiredError,
  ValidationError,
  markReminderNotified,
  reminderSummary,
  setReminderStatus,
} from '@/lib/memory';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (!isRequestAuthorized(request)) {
    return json({ error: 'Session khatam ho gaya. Dobara login karein.' }, 401);
  }

  const { id: rawId } = await params;
  const id = /^\d+$/.test(rawId) ? Number(rawId) : NaN;
  if (!Number.isInteger(id) || id <= 0) {
    return json({ error: 'Reminder nahi mila.' }, 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Request theek nahi hai.' }, 400);
  }

  const payload =
    body && typeof body === 'object' ? (body as { status?: unknown; notified?: unknown }) : {};
  const rawStatus = payload.status;
  const notified = payload.notified === true;

  if (rawStatus === undefined && !notified) {
    return json({ error: 'status ya notified zaroori hai.' }, 400);
  }
  if (rawStatus !== undefined && rawStatus !== 'done' && rawStatus !== 'cancelled') {
    return json({ error: 'status sirf done ya cancelled ho sakta hai.' }, 400);
  }

  try {
    const result =
      rawStatus !== undefined
        ? await setReminderStatus(id, rawStatus)
        : await markReminderNotified(id);

    if (!result.reminder) {
      return json({ error: 'Reminder nahi mila.' }, 404);
    }

    return json({
      ok: true,
      changed: result.changed,
      reminder: reminderSummary(result.reminder),
    });
  } catch (error) {
    if (error instanceof SetupRequiredError) {
      return json({ ok: false, error: error.message, needs_setup: true }, 503);
    }
    if (error instanceof ValidationError) {
      return json({ ok: false, error: error.message }, 400);
    }
    console.error(
      'Reminders PATCH failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return json({ ok: false, error: MEMORY_DB_ERROR }, 500);
  }
}
