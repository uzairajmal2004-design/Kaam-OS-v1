import { AssistantError, runAssistant, type ChatMessage } from '@/lib/assistant/agent';
import { isRequestAuthorized } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const AUTH_ERROR = 'Session khatam ho gaya. Dobara login karein.';

function jsonError(error: string, status: number): Response {
  return Response.json({ error }, { status });
}

export async function POST(request: Request): Promise<Response> {
  if (!isRequestAuthorized(request)) {
    return jsonError(AUTH_ERROR, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Request theek nahi hai.', 400);
  }

  const rawMessages =
    body && typeof body === 'object' ? (body as { messages?: unknown }).messages : undefined;
  if (!Array.isArray(rawMessages)) {
    return jsonError('Messages zaroori hain.', 400);
  }

  const messages: ChatMessage[] = [];
  for (const item of rawMessages.slice(-16)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if ((role === 'user' || role === 'assistant') && typeof content === 'string') {
      const clean = content.trim().slice(0, 2000);
      if (clean) messages.push({ role, content: clean });
    }
  }

  const last = messages[messages.length - 1];
  if (!last || last.role !== 'user') {
    return jsonError('Aakhri message aap ka sawal hona chahiye.', 400);
  }

  try {
    const result = await runAssistant(messages);
    return Response.json(result);
  } catch (error) {
    if (error instanceof AssistantError) {
      return jsonError(error.message, error.status);
    }
    console.error('Assistant route error:', error instanceof Error ? error.message : 'unknown error');
    return jsonError('Aashi se baat nahi ho rahi. Thori der baad dobara try karein.', 500);
  }
}
