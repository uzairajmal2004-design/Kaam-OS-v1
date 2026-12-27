'use server';

import { revalidatePath } from 'next/cache';
import { isLoggedIn } from '@/lib/auth';
import {
  SetupRequiredError,
  ValidationError,
  addMemory,
  addReminder,
  deleteMemory,
  memoryFriendlyError,
  parsePktDateTime,
  setReminderStatus,
  type Memory,
  type Reminder,
} from '@/lib/memory';

export type MemoryActionResult =
  | { ok: true; message: string; memory?: Memory }
  | { ok: false; error: string; needsSetup?: boolean };

export type ReminderActionResult =
  | { ok: true; message: string; reminder?: Reminder }
  | { ok: false; error: string; needsSetup?: boolean };

const AUTH_ERROR = 'Session khatam ho gaya. Dobara login karein.';

function parseId(value: unknown): number | null {
  const id = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function failure(action: string, error: unknown): { ok: false; error: string; needsSetup?: boolean } {
  if (!(error instanceof SetupRequiredError) && !(error instanceof ValidationError)) {
    console.error(`${action} failed:`, error instanceof Error ? error.message : 'unknown error');
  }
  return {
    ok: false,
    error: memoryFriendlyError(error),
    ...(error instanceof SetupRequiredError ? { needsSetup: true } : {}),
  };
}

function revalidateMemoryPages(): void {
  revalidatePath('/memories');
  revalidatePath('/dashboard');
  revalidatePath('/aashi');
}

export async function addMemoryAction(
  content: string,
  category?: string,
): Promise<MemoryActionResult> {
  if (!(await isLoggedIn())) return { ok: false, error: AUTH_ERROR };

  try {
    const memory = await addMemory(
      typeof content === 'string' ? content : '',
      typeof category === 'string' ? category : null,
    );
    revalidateMemoryPages();
    return { ok: true, message: 'Memory save ho gayi.', memory };
  } catch (error) {
    return failure('addMemory', error);
  }
}

export async function deleteMemoryAction(id: number): Promise<MemoryActionResult> {
  if (!(await isLoggedIn())) return { ok: false, error: AUTH_ERROR };

  const parsedId = parseId(id);
  if (!parsedId) return { ok: false, error: 'Memory nahi mili.' };

  try {
    await deleteMemory(parsedId);
    revalidateMemoryPages();
    return { ok: true, message: 'Memory delete ho gayi.' };
  } catch (error) {
    return failure('deleteMemory', error);
  }
}

export async function addReminderAction(
  title: string,
  dueAt: string,
  speechText?: string,
): Promise<ReminderActionResult> {
  if (!(await isLoggedIn())) return { ok: false, error: AUTH_ERROR };

  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle) return { ok: false, error: 'Reminder ka naam likhein.' };
  if (cleanTitle.length > 300) return { ok: false, error: 'Reminder ka naam bohat lamba hai.' };

  const parsedDue = parsePktDateTime(typeof dueAt === 'string' ? dueAt : '');
  if (!parsedDue) {
    return { ok: false, error: 'Reminder ka date aur time theek se likhein.' };
  }
  if (parsedDue.getTime() <= Date.now()) {
    return { ok: false, error: 'Reminder ka waqt guzar chuka hai. Aane wala waqt chunein.' };
  }

  try {
    const reminder = await addReminder({
      title: cleanTitle,
      dueAt: parsedDue.toISOString(),
      speechText: typeof speechText === 'string' ? speechText : null,
    });
    revalidateMemoryPages();
    return { ok: true, message: 'Reminder set ho gaya.', reminder };
  } catch (error) {
    return failure('addReminder', error);
  }
}

export async function updateReminderAction(
  id: number,
  status: 'done' | 'cancelled',
): Promise<ReminderActionResult> {
  if (!(await isLoggedIn())) return { ok: false, error: AUTH_ERROR };

  const parsedId = parseId(id);
  if (!parsedId) return { ok: false, error: 'Reminder nahi mila.' };
  if (status !== 'done' && status !== 'cancelled') {
    return { ok: false, error: 'Reminder status theek nahi hai.' };
  }

  try {
    const result = await setReminderStatus(parsedId, status);
    if (!result.reminder) return { ok: false, error: 'Reminder nahi mila.' };
    revalidateMemoryPages();
    return {
      ok: true,
      message: status === 'done' ? 'Reminder done mark ho gaya.' : 'Reminder cancel ho gaya.',
      reminder: result.reminder,
    };
  } catch (error) {
    return failure('setReminderStatus', error);
  }
}
