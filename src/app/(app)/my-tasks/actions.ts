'use server';

import { revalidatePath } from 'next/cache';
import { isLoggedIn } from '@/lib/auth';
import {
  DB_ERROR,
  addTask,
  deleteTask,
  setTaskDone,
  updateTaskTitle,
  type Task,
} from '@/lib/tasks';

export type TaskActionResult =
  | { ok: true; message: string; task?: Task }
  | { ok: false; error: string };

const AUTH_ERROR = 'Session khatam ho gaya. Dobara login karein.';

async function checkAuth(): Promise<TaskActionResult | null> {
  if (!(await isLoggedIn())) {
    return { ok: false, error: AUTH_ERROR };
  }
  return null;
}

function revalidateTaskPages(): void {
  revalidatePath('/my-tasks');
  revalidatePath('/dashboard');
}

function parseId(value: unknown): number | null {
  const id = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function logFailure(action: string, error: unknown): void {
  console.error(`${action} failed:`, error instanceof Error ? error.message : 'unknown error');
}

export async function addTaskAction(title: string): Promise<TaskActionResult> {
  const denied = await checkAuth();
  if (denied) return denied;

  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle) {
    return { ok: false, error: 'Task khali nahi ho sakta. Kuch likh kar Add dabayen.' };
  }

  try {
    const task = await addTask(cleanTitle);
    revalidateTaskPages();
    return { ok: true, message: 'Task add ho gaya.', task };
  } catch (error) {
    logFailure('addTask', error);
    return { ok: false, error: DB_ERROR };
  }
}

export async function updateTaskTitleAction(
  taskId: number,
  title: string,
): Promise<TaskActionResult> {
  const denied = await checkAuth();
  if (denied) return denied;

  const id = parseId(taskId);
  if (!id) return { ok: false, error: 'Task nahi mila.' };

  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle) {
    return { ok: false, error: 'Task khali nahi ho sakta.' };
  }

  try {
    const task = await updateTaskTitle(id, cleanTitle);
    revalidateTaskPages();
    return { ok: true, message: 'Task update ho gaya.', task };
  } catch (error) {
    logFailure('updateTaskTitle', error);
    return { ok: false, error: DB_ERROR };
  }
}

export async function setTaskDoneAction(
  taskId: number,
  done: boolean,
): Promise<TaskActionResult> {
  const denied = await checkAuth();
  if (denied) return denied;

  const id = parseId(taskId);
  if (!id) return { ok: false, error: 'Task nahi mila.' };

  try {
    const task = await setTaskDone(id, Boolean(done));
    revalidateTaskPages();
    return { ok: true, message: '', task };
  } catch (error) {
    logFailure('setTaskDone', error);
    return { ok: false, error: DB_ERROR };
  }
}

export async function deleteTaskAction(taskId: number): Promise<TaskActionResult> {
  const denied = await checkAuth();
  if (denied) return denied;

  const id = parseId(taskId);
  if (!id) return { ok: false, error: 'Task nahi mila.' };

  try {
    await deleteTask(id);
    revalidateTaskPages();
    return { ok: true, message: 'Task delete ho gaya.' };
  } catch (error) {
    logFailure('deleteTask', error);
    return { ok: false, error: DB_ERROR };
  }
}
