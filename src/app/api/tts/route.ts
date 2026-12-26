import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { isLoggedIn } from '@/lib/auth';
import { cleanTextForSpeech } from '@/lib/assistant/voice';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const DEFAULT_VOICE = 'ur-PK-UzmaNeural';
const MAX_TEXT_LENGTH = 1500;

function jsonError(error: string, status: number): Response {
  return Response.json({ error }, { status });
}

function resolveVoice(): string {
  const configured = (process.env.AASHI_TTS_VOICE ?? '').trim();
  return /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural$/.test(configured) ? configured : DEFAULT_VOICE;
}

export async function POST(request: Request): Promise<Response> {
  if (!(await isLoggedIn())) {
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
  if (typeof rawText !== 'string') {
    return jsonError('Text zaroori hai.', 400);
  }

  const text = cleanTextForSpeech(rawText).slice(0, MAX_TEXT_LENGTH);
  if (!text) {
    return jsonError('Text khali nahi ho sakta.', 400);
  }

  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(resolveVoice(), OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text);
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.from(chunk));
    }
    const audio = Buffer.concat(chunks);
    if (audio.length === 0) {
      return jsonError('Awaaz abhi nahi ban saki. Dobara try karein.', 502);
    }

    return new Response(new Uint8Array(audio), {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(audio.length),
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch (error) {
    console.error(
      'Aashi TTS error:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return jsonError('Urdu awaaz abhi nahi ban saki. Dobara try karein.', 502);
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore socket cleanup errors.
    }
  }
}
