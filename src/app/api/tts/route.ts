import type { Readable } from 'node:stream';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { isRequestAuthorized } from '@/lib/auth';
import { cleanTextForSpeech } from '@/lib/assistant/voice';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const DEFAULT_VOICE = 'ur-PK-UzmaNeural';
const MAX_TEXT_LENGTH = 1500;
const AUDIO_FORMAT = OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3;
const SYNTHESIS_ATTEMPTS = 2;

type CachedTts = {
  voice: string;
  tts: MsEdgeTTS;
};

type SynthesisStart = {
  audioStream: Readable;
  iterator: AsyncIterator<Buffer>;
  firstChunk: Buffer;
};

const globalForTts = globalThis as typeof globalThis & {
  __aashiTtsCache?: CachedTts;
};

function jsonError(error: string, status: number): Response {
  return Response.json({ error }, { status });
}

function resolveVoice(): string {
  const configured = (process.env.AASHI_TTS_VOICE ?? '').trim();
  return /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural$/.test(configured) ? configured : DEFAULT_VOICE;
}

function getTts(voice: string): MsEdgeTTS {
  const cached = globalForTts.__aashiTtsCache;
  if (cached && cached.voice === voice) return cached.tts;
  if (cached) {
    try {
      cached.tts.close();
    } catch {
      // Ignore socket cleanup errors.
    }
  }
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 5000,
    synthesisTimeoutMs: 15000,
  });
  globalForTts.__aashiTtsCache = { voice, tts };
  return tts;
}

function logSynthesisError(error: unknown): void {
  console.error('Aashi TTS error:', error instanceof Error ? error.message : 'unknown error');
}

async function startSynthesis(
  voice: string,
  text: string,
  signal: AbortSignal,
): Promise<SynthesisStart> {
  const tts = getTts(voice);
  await tts.setMetadata(voice, AUDIO_FORMAT);
  if (signal.aborted) throw new Error('Request aborted');

  const audioStream = tts.toStream(text).audioStream as Readable;
  const iterator = audioStream[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
  const onAbort = () => audioStream.destroy();
  signal.addEventListener('abort', onAbort, { once: true });

  try {
    const first = await iterator.next();
    if (first.done || !first.value || first.value.length === 0) {
      throw new Error('Empty audio stream');
    }
    if (signal.aborted) throw new Error('Request aborted');
    return { audioStream, iterator, firstChunk: first.value };
  } catch (error) {
    audioStream.destroy();
    throw error;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

async function buildSpeechResponse(rawText: unknown, signal: AbortSignal): Promise<Response> {
  if (typeof rawText !== 'string') {
    return jsonError('Text zaroori hai.', 400);
  }

  const text = cleanTextForSpeech(rawText).slice(0, MAX_TEXT_LENGTH);
  if (!text) {
    return jsonError('Text khali nahi ho sakta.', 400);
  }
  if (signal.aborted) {
    return jsonError('Request cancel ho gayi.', 499);
  }

  const voice = resolveVoice();
  let started: SynthesisStart | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < SYNTHESIS_ATTEMPTS && !started; attempt += 1) {
    try {
      started = await startSynthesis(voice, text, signal);
    } catch (error) {
      lastError = error;
      if (signal.aborted) break;
    }
  }

  if (!started) {
    if (signal.aborted) {
      return jsonError('Request cancel ho gayi.', 499);
    }
    logSynthesisError(lastError);
    return jsonError('Urdu awaaz abhi nahi ban saki. Dobara try karein.', 502);
  }

  const { audioStream, iterator, firstChunk } = started;
  let cleanedUp = false;
  const onAbort = () => {
    audioStream.destroy();
  };
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    signal.removeEventListener('abort', onAbort);
  };
  signal.addEventListener('abort', onAbort, { once: true });

  if (signal.aborted) {
    cleanup();
    audioStream.destroy();
    return jsonError('Request cancel ho gayi.', 499);
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(firstChunk));
    },
    async pull(controller) {
      try {
        while (true) {
          const next = await iterator.next();
          if (next.done) {
            cleanup();
            controller.close();
            return;
          }
          if (next.value && next.value.length > 0) {
            controller.enqueue(new Uint8Array(next.value));
            return;
          }
        }
      } catch (error) {
        cleanup();
        controller.error(error instanceof Error ? error : new Error('TTS stream failed'));
      }
    },
    cancel() {
      cleanup();
      audioStream.destroy();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'private, max-age=3600',
      'X-Accel-Buffering': 'no',
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  if (!isRequestAuthorized(request)) {
    return jsonError('Session khatam ho gaya. Dobara login karein.', 401);
  }

  const url = new URL(request.url);
  if (url.searchParams.get('warm') === '1') {
    const voice = resolveVoice();
    try {
      await getTts(voice).setMetadata(voice, AUDIO_FORMAT);
      return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      logSynthesisError(error);
      return jsonError('Awaaz service taiyar nahi ho saki.', 503);
    }
  }

  return buildSpeechResponse(url.searchParams.get('text'), request.signal);
}

export async function POST(request: Request): Promise<Response> {
  if (!isRequestAuthorized(request)) {
    return jsonError('Session khatam ho gaya. Dobara login karein.', 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Request theek nahi hai.', 400);
  }

  const rawText =
    body && typeof body === 'object' ? (body as { text?: unknown }).text : undefined;
  return buildSpeechResponse(rawText, request.signal);
}
