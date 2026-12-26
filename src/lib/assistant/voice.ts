// Shared speech helpers for Aashi's always-on wake word and voice conversation.
// Safe to import from both client components and server routes.

const LATIN_WAKE_CORE =
  '(?:a+sh+i+|a+sh+ee|a+sh+e+y?|a+sh+y|a+ch+i+|a+ch+ee|a+si+y?|a+se+y?|a+sh+aa?|a+ish+i+|ay+sh+i+|a+ish+a|a+sh+ley)';

const LATIN_WAKE_RE = new RegExp(
  `(?<![a-z])(?:(?:hey|hay|ok|okay|oye|arey)[\\s,]+)?${LATIN_WAKE_CORE}(?![a-z])`,
  'i',
);
const LATIN_WAKE_ONLY_RE = new RegExp(`(?<![a-z])${LATIN_WAKE_CORE}(?![a-z])`, 'i');
const URDU_WAKE_RE = /(?:عاشی|آشی|ایشی|آیشی|عشی|عشِی|عاشیه|عاشیہ|آشیه)/u;
const HINDI_WAKE_RE = /(?:आशी|अशी|आशि|अशि|आसी|आची|आईशी|आयशी|आइशी)/u;

const URDU_SLEEP_TRIGGER_RE = /(?:سو\s*جا|سوجا|بند\s*ہو|بند\s*کر|چپ|خاموش|آرام\s*کرو|بس\s*کرو|سو\s*جاو)/u;
const URDU_SLEEP_ONLY_RE =
  /^(?:سو\s*جاؤ?|سو\s*جاو|سوجاؤ?|سوجاو|بند\s*ہو\s*جاؤ?|بند\s*ہو\s*جاو|چپ\s*رہو|چپ\s*ہو\s*جاؤ?|خاموش\s*رہو|بس\s*کرو)$/u;
const HINDI_SLEEP_TRIGGER_RE = /(?:सो\s*जाओ?|बंद\s*हो|चुप|खामोश|बस\s*करो)/u;
const HINDI_SLEEP_ONLY_RE =
  /^(?:सो\s*जाओ?|सो\s*जाओ|बंद\s*हो\s*जाओ?|चुप\s*रहो|खामोश\s*रहो|बस\s*करो)$/u;
const LATIN_SLEEP_TRIGGER_RE =
  /\b(?:so+\s*ja+o|so+\s*jaao|so+\s*ja|so+\s*jaye|soo?\s*ja+o|band\s*ho+|band\s*karo|bund\s*ho+|chup\s*(?:raho|ho)?|khamosh|silent|quiet|shh+|bas\s*karo|aashi\s+bas|stop|sleep)\b/i;
const LATIN_SLEEP_ONLY_RE =
  /^(?:so+\s*(?:ja+o|jaao|ja|jaye)|soo?\s*ja+o|band\s*(?:ho+|hu+)?\s*(?:ja+o|jaao|ja|jaye)?|bund\s*(?:ho+|hu+)?\s*(?:ja+o|jaao)?|chup\s*(?:raho|ho)?|khamosh|stop|sleep|bas\s*karo)$/i;

export function normalizeSpeechText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[’'`]/g, '')
    .replace(/[“”"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export type WakeWordMatch = {
  matched: string;
  command: string;
};

export function findWakeWord(text: string): WakeWordMatch | null {
  const normalized = normalizeSpeechText(text);
  if (!normalized) return null;

  let best: { index: number; matched: string; command: string } | null = null;

  for (const base of [LATIN_WAKE_RE, URDU_WAKE_RE, HINDI_WAKE_RE]) {
    const pattern = new RegExp(base.source, base.flags);
    const match = pattern.exec(normalized);
    if (!match) continue;
    if (best && match.index >= best.index) continue;

    const command = normalized
      .slice(match.index + match[0].length)
      .replace(/^[\s,،.۔!?؟:;-]+/u, '')
      .trim();
    best = { index: match.index, matched: match[0], command };
  }

  return best ? { matched: best.matched, command: best.command } : null;
}

export function hasWakeWord(text: string): boolean {
  const normalized = normalizeSpeechText(text);
  if (!normalized) return false;
  return LATIN_WAKE_ONLY_RE.test(normalized) || URDU_WAKE_RE.test(normalized) || HINDI_WAKE_RE.test(normalized);
}

export function isSleepCommand(text: string): boolean {
  const normalized = normalizeSpeechText(text).toLowerCase();
  if (!normalized) return false;

  const wake = hasWakeWord(normalized);

  if (URDU_SLEEP_TRIGGER_RE.test(normalized) || HINDI_SLEEP_TRIGGER_RE.test(normalized)) {
    if (wake) return true;
    return URDU_SLEEP_ONLY_RE.test(normalized) || HINDI_SLEEP_ONLY_RE.test(normalized);
  }

  if (LATIN_SLEEP_TRIGGER_RE.test(normalized)) {
    if (wake) return true;
    return LATIN_SLEEP_ONLY_RE.test(normalized);
  }

  return false;
}

export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/[*_~#>|&]+/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
