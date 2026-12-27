import { getSupabaseAdmin } from './supabase';

export const PKT_TIME_ZONE = 'Asia/Karachi';
export const PKT_OFFSET = '+05:00';
const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

export const MEMORY_SETUP_FILE = 'supabase/migrations/20261227_aashi_memory_reminders.sql';
export const MEMORY_SETUP_ERROR =
  'Memory aur reminders ki Supabase tables abhi nahi bani hain. supabase/migrations/20261227_aashi_memory_reminders.sql ko Supabase SQL Editor mein chalayein, phir dobara koshish karein.';
export const MEMORY_DB_ERROR =
  'Memory database se baat nahi ho rahi. Internet aur Supabase secrets check karein.';

const MEMORY_TABLE = 'aashi_memories';
const REMINDER_TABLE = 'aashi_reminders';
const MEMORY_COLUMNS = 'id, content, category, created_at';
const REMINDER_COLUMNS =
  'id, title, speech_text, due_at, status, notified_at, completed_at, created_at';

export type Memory = {
  id: number;
  content: string;
  category: string | null;
  created_at: string;
};

export type ReminderStatus = 'pending' | 'done' | 'cancelled';

export type Reminder = {
  id: number;
  title: string;
  speech_text: string | null;
  due_at: string;
  status: ReminderStatus;
  notified_at: string | null;
  completed_at: string | null;
  created_at: string;
};

export class SetupRequiredError extends Error {
  constructor() {
    super(MEMORY_SETUP_ERROR);
    this.name = 'SetupRequiredError';
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

type SupabaseErrorLike = {
  code?: string;
  message?: string;
  details?: string;
};

export function isMemorySetupError(error: unknown): boolean {
  if (error instanceof SetupRequiredError) return true;
  if (!error || typeof error !== 'object') return false;
  const candidate = error as SupabaseErrorLike;
  const code = candidate.code ?? '';
  const message = `${candidate.message ?? ''} ${candidate.details ?? ''}`.toLowerCase();
  return (
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    code === '42P01' ||
    message.includes('could not find the table') ||
    message.includes('schema cache')
  );
}

function fail(error: unknown): never {
  if (isMemorySetupError(error)) throw new SetupRequiredError();
  if (error instanceof ValidationError) throw error;
  const message =
    error && typeof error === 'object' && typeof (error as SupabaseErrorLike).message === 'string'
      ? (error as SupabaseErrorLike).message
      : 'Memory database request failed';
  throw new Error(message);
}

export function memoryFriendlyError(error: unknown): string {
  if (error instanceof SetupRequiredError) return MEMORY_SETUP_ERROR;
  if (error instanceof ValidationError) return error.message;
  return MEMORY_DB_ERROR;
}

export function getPktNowIso(date = new Date()): string {
  return new Date(date.getTime() + PKT_OFFSET_MS).toISOString().slice(0, 19) + PKT_OFFSET;
}

export function formatPktDateTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: PKT_TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function parsePktDateTime(value: string): Date | null {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;

  let candidate = trimmed.replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/.test(candidate)) {
    candidate += PKT_OFFSET;
  }

  const time = Date.parse(candidate);
  if (!Number.isFinite(time)) return null;
  return new Date(time);
}

const SECRET_PATTERNS: RegExp[] = [
  /(^|[^a-z])(otp|one[\s-]?time[\s-]?(password|code|pin))([^a-z]|$)/i,
  /(^|[^a-z])(password|passcode|pwd)([^a-z]|$)/i,
  /(^|[^a-z])pin\s*(code|number|no\.?)?([^a-z]|$)/i,
  /(^|[^a-z])(cvv|cvc|card\s*(number|no\.?|details?)|atm\s*pin)([^a-z]|$)/i,
  /(^|[^a-z])(iban|bank\s*account\s*(number|no\.?)|account\s*(number|no\.?))([^a-z]|$)/i,
  /\b(?:\d[ -]*?){13,19}\b/,
  /(او\s*ٹی\s*پی|پاس\s*ورڈ|شناختی\s*کارڈ|بینک\s*اکاؤنٹ|کارڈ\s*نمبر)/,
];

export function containsSensitiveSecret(text: string): boolean {
  return SECRET_PATTERNS.some((pattern) => pattern.test(text));
}

function cleanMemoryContent(content: string): string {
  if (typeof content !== 'string') throw new ValidationError('Yaad rakhne ke liye baat likhna zaroori hai.');
  const clean = content.replace(/\s+/g, ' ').trim();
  if (!clean) throw new ValidationError('Yaad rakhne ke liye baat khali nahi ho sakti.');
  if (clean.length > 2000) throw new ValidationError('Baat bohat lambi hai. Chhota kar ke save karein.');
  if (containsSensitiveSecret(clean)) {
    throw new ValidationError(
      'OTP, password, PIN, card ya bank account number save nahi kar sakti. Aisi baat save na karein.',
    );
  }
  return clean;
}

function cleanCategory(category?: string | null): string | null {
  if (typeof category !== 'string') return null;
  const clean = category.replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  return clean.slice(0, 60);
}

export function memorySummary(memory: Memory) {
  return {
    id: memory.id,
    content: memory.content,
    category: memory.category,
    created_at: memory.created_at,
  };
}

export function reminderSummary(reminder: Reminder) {
  return {
    id: reminder.id,
    title: reminder.title,
    speech_text: reminder.speech_text,
    due_at: reminder.due_at,
    due_at_pkt: formatPktDateTime(reminder.due_at),
    status: reminder.status,
    notified_at: reminder.notified_at,
    completed_at: reminder.completed_at,
    created_at: reminder.created_at,
  };
}

export async function getMemories(limit = 100): Promise<Memory[]> {
  const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 500);
  const { data, error } = await getSupabaseAdmin()
    .from(MEMORY_TABLE)
    .select(MEMORY_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(safeLimit);

  if (error) fail(error);
  return (data ?? []) as Memory[];
}

export async function searchMemories(query: string, limit = 20): Promise<Memory[]> {
  const clean = typeof query === 'string' ? query.trim().toLowerCase() : '';
  const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 100);
  const memories = await getMemories(500);

  if (!clean) return memories.slice(0, safeLimit);

  const stopWords = new Set([
    'ka', 'ki', 'ke', 'ko', 'se', 'mein', 'me', 'par', 'aur', 'ya', 'tha', 'thi', 'the',
    'wala', 'wali', 'wale', 'about', 'remember', 'saved', 'memory', 'yaad', 'karo', 'kya',
    'hai', 'hain', 'and', 'for', 'the', 'what', 'tell', 'mujhe', 'mera', 'meri',
  ]);
  const tokens = clean
    .split(/[^\p{L}\p{N}]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !stopWords.has(token));

  if (tokens.length === 0) {
    return memories
      .filter((memory) => `${memory.content} ${memory.category ?? ''}`.toLowerCase().includes(clean))
      .slice(0, safeLimit);
  }

  const scored = memories
    .map((memory) => {
      const haystack = `${memory.content} ${memory.category ?? ''}`.toLowerCase();
      let score = 0;
      for (const token of tokens) {
        if (haystack.includes(token)) score += 1;
      }
      if (haystack.includes(clean)) score += 3;
      return { memory, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, safeLimit).map((item) => item.memory);
}

export async function getMemoryById(id: number): Promise<Memory | null> {
  const { data, error } = await getSupabaseAdmin()
    .from(MEMORY_TABLE)
    .select(MEMORY_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) fail(error);
  return (data as Memory | null) ?? null;
}

export async function addMemory(content: string, category?: string | null): Promise<Memory> {
  const clean = cleanMemoryContent(content);
  const cleanCat = cleanCategory(category);
  const { data, error } = await getSupabaseAdmin()
    .from(MEMORY_TABLE)
    .insert({ content: clean, category: cleanCat })
    .select(MEMORY_COLUMNS)
    .single();

  if (error) fail(error);
  return data as Memory;
}

export async function deleteMemory(id: number): Promise<void> {
  const { error } = await getSupabaseAdmin().from(MEMORY_TABLE).delete().eq('id', id);
  if (error) fail(error);
}

export async function getReminders(limit = 200): Promise<Reminder[]> {
  const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 500);
  const { data, error } = await getSupabaseAdmin()
    .from(REMINDER_TABLE)
    .select(REMINDER_COLUMNS)
    .order('due_at', { ascending: true })
    .limit(safeLimit);

  if (error) fail(error);
  return (data ?? []) as Reminder[];
}

export async function getPendingReminders(limit = 100): Promise<Reminder[]> {
  const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 500);
  const { data, error } = await getSupabaseAdmin()
    .from(REMINDER_TABLE)
    .select(REMINDER_COLUMNS)
    .eq('status', 'pending')
    .order('due_at', { ascending: true })
    .limit(safeLimit);

  if (error) fail(error);
  return (data ?? []) as Reminder[];
}

export async function getReminderById(id: number): Promise<Reminder | null> {
  const { data, error } = await getSupabaseAdmin()
    .from(REMINDER_TABLE)
    .select(REMINDER_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) fail(error);
  return (data as Reminder | null) ?? null;
}

export async function getDueReminders(now = new Date()): Promise<Reminder[]> {
  const { data, error } = await getSupabaseAdmin()
    .from(REMINDER_TABLE)
    .select(REMINDER_COLUMNS)
    .eq('status', 'pending')
    .is('notified_at', null)
    .lte('due_at', now.toISOString())
    .order('due_at', { ascending: true })
    .limit(50);

  if (error) fail(error);
  return (data ?? []) as Reminder[];
}

export async function getRemindersForDevice(): Promise<Reminder[]> {
  const { data, error } = await getSupabaseAdmin()
    .from(REMINDER_TABLE)
    .select(REMINDER_COLUMNS)
    .eq('status', 'pending')
    .is('notified_at', null)
    .order('due_at', { ascending: true })
    .limit(300);

  if (error) fail(error);
  return (data ?? []) as Reminder[];
}

export async function addReminder(input: {
  title: string;
  dueAt: string;
  speechText?: string | null;
}): Promise<Reminder> {
  const title = typeof input.title === 'string' ? input.title.replace(/\s+/g, ' ').trim() : '';
  if (!title) throw new ValidationError('Reminder ka naam khali nahi ho sakta.');
  if (title.length > 300) throw new ValidationError('Reminder ka naam bohat lamba hai.');

  const due = parsePktDateTime(input.dueAt);
  if (!due) {
    throw new ValidationError(
      'Reminder ka waqt theek nahi hai. ISO format mein +05:00 ke sath bhejein, jaise 2026-12-27T17:00:00+05:00.',
    );
  }

  const speech =
    typeof input.speechText === 'string' ? input.speechText.replace(/\s+/g, ' ').trim() : '';
  if (speech.length > 800) throw new ValidationError('Reminder ka message bohat lamba hai.');

  const { data, error } = await getSupabaseAdmin()
    .from(REMINDER_TABLE)
    .insert({
      title,
      speech_text: speech || null,
      due_at: due.toISOString(),
    })
    .select(REMINDER_COLUMNS)
    .single();

  if (error) fail(error);
  return data as Reminder;
}

export type ReminderUpdateResult = {
  reminder: Reminder | null;
  changed: boolean;
};

export async function markReminderNotified(id: number): Promise<ReminderUpdateResult> {
  const now = new Date().toISOString();
  const { data, error } = await getSupabaseAdmin()
    .from(REMINDER_TABLE)
    .update({ notified_at: now })
    .eq('id', id)
    .eq('status', 'pending')
    .is('notified_at', null)
    .select(REMINDER_COLUMNS);

  if (error) fail(error);

  const updated = Array.isArray(data) && data.length > 0 ? (data[0] as Reminder) : null;
  if (updated) return { reminder: updated, changed: true };

  const existing = await getReminderById(id);
  return { reminder: existing, changed: false };
}

export async function setReminderStatus(
  id: number,
  status: Exclude<ReminderStatus, 'pending'>,
): Promise<ReminderUpdateResult> {
  const { data, error } = await getSupabaseAdmin()
    .from(REMINDER_TABLE)
    .update({ status, completed_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'pending')
    .select(REMINDER_COLUMNS);

  if (error) fail(error);

  const updated = Array.isArray(data) && data.length > 0 ? (data[0] as Reminder) : null;
  if (updated) return { reminder: updated, changed: true };

  const existing = await getReminderById(id);
  return { reminder: existing, changed: false };
}

export type AssistantMemoryContext = {
  memories: Memory[];
  reminders: Reminder[];
  setupRequired: boolean;
  unavailable: boolean;
};

export async function getAssistantMemoryContext(): Promise<AssistantMemoryContext> {
  try {
    const [memories, reminders] = await Promise.all([getMemories(60), getPendingReminders(20)]);
    return { memories, reminders, setupRequired: false, unavailable: false };
  } catch (error) {
    if (error instanceof SetupRequiredError) {
      return { memories: [], reminders: [], setupRequired: true, unavailable: false };
    }
    console.error(
      'Aashi memory context load failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return { memories: [], reminders: [], setupRequired: false, unavailable: true };
  }
}
