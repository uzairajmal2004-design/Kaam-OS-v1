import { getSupabaseAdmin } from './supabase';

export type Task = {
  id: number;
  title: string;
  done: boolean;
  created_at: string;
};

// Same Supabase table as the original Kaam OS app. Never drop or rename it.
const TABLE = 'tasks';
const TASK_COLUMNS = 'id, title, done, created_at';

export const DB_ERROR =
  'Database se baat nahi ho rahi. Internet aur Supabase secrets check karein.';

export async function getTasks(): Promise<Task[]> {
  const { data, error } = await getSupabaseAdmin()
    .from(TABLE)
    .select(TASK_COLUMNS)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as Task[];
}

export async function addTask(title: string): Promise<Task> {
  const { data, error } = await getSupabaseAdmin()
    .from(TABLE)
    .insert({ title })
    .select(TASK_COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return data as Task;
}

export async function updateTaskTitle(id: number, title: string): Promise<Task> {
  const { data, error } = await getSupabaseAdmin()
    .from(TABLE)
    .update({ title })
    .eq('id', id)
    .select(TASK_COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return data as Task;
}

export async function setTaskDone(id: number, done: boolean): Promise<Task> {
  const { data, error } = await getSupabaseAdmin()
    .from(TABLE)
    .update({ done })
    .eq('id', id)
    .select(TASK_COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return data as Task;
}

export async function deleteTask(id: number): Promise<void> {
  const { error } = await getSupabaseAdmin().from(TABLE).delete().eq('id', id);
  if (error) throw new Error(error.message);
}
