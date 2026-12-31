import { randomUUID } from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase';
import { MEDIA_USAGES, type MediaUsage } from './constants';
import {
  RAVALUXE_BUCKET,
  RAVALUXE_MEDIA_ERROR,
  RavaluxeIntegrationError,
  fail,
  logActivity,
} from './db';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-image-2.6-flare';
const REQUEST_TIMEOUT_MS = 50000;
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const ALLOWED_SOURCE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_SIZES = new Set(['auto', '1024x1024', '1024x1536', '1536x1024']);
const ALLOWED_QUALITIES = new Set(['auto', 'low', 'medium', 'high']);
const OUTPUT_FORMATS: Record<string, { mime: string; ext: string }> = {
  png: { mime: 'image/png', ext: 'png' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  webp: { mime: 'image/webp', ext: 'webp' },
};

type ImageAiConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
};

function resolveImageAiConfig(): ImageAiConfig | null {
  const apiKey = (process.env.OPENAI_API_KEY ?? '').trim();
  if (!apiKey) return null;
  let baseUrl = (process.env.OPENAI_BASE_URL ?? '').trim() || DEFAULT_BASE_URL;
  baseUrl = baseUrl.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(baseUrl)) baseUrl = `https://${baseUrl}`;
  const model = (process.env.OPENAI_IMAGE_MODEL ?? '').trim() || DEFAULT_MODEL;
  return { apiKey, baseUrl, model };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function safeUpstreamMessage(text: string): string {
  const clean = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return clean.slice(0, 240);
}

function extractApiErrorMessage(rawText: string): string {
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (isRecord(parsed)) {
      const error = parsed.error;
      if (isRecord(error) && typeof error.message === 'string') return safeUpstreamMessage(error.message);
      if (typeof parsed.message === 'string') return safeUpstreamMessage(parsed.message);
    }
  } catch {
    // Fall through to the raw response snippet.
  }
  return safeUpstreamMessage(rawText);
}

export async function getImageAiStatus(): Promise<{
  configured: boolean;
  connected: boolean;
  message: string;
}> {
  const config = resolveImageAiConfig();
  if (!config) {
    return {
      configured: false,
      connected: false,
      message: 'OpenAI image generation connected nahi hai. OPENAI_API_KEY server env mein add karein; tab tak original/edited photos manually upload karein.',
    };
  }

  try {
    const response = await fetch(`${config.baseUrl}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${config.apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (response.status === 401 || response.status === 403) {
      return {
        configured: true,
        connected: false,
        message: 'OpenAI image API key galat ya permission ke baghair hai. OPENAI_API_KEY check karein.',
      };
    }
    if (!response.ok) {
      return {
        configured: true,
        connected: false,
        message: `OpenAI image API check nahi ho saki (HTTP ${response.status}). Baad mein try karein.`,
      };
    }
    return {
      configured: true,
      connected: true,
      message: `OpenAI Image API connected hai (model: ${config.model}). Generated/edited photo Not approved media mein save hogi; approve aap karenge.`,
    };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return {
      configured: true,
      connected: false,
      message: timedOut
        ? 'OpenAI image API ne waqt laga diya. Baad mein status check karein.'
        : 'OpenAI image API se rabta nahi ho raha. Internet aur OPENAI_BASE_URL check karein.',
    };
  }
}

export async function generateOrEditProductImage(payload: Record<string, unknown>): Promise<{
  mediaId: string;
  message: string;
}> {
  const config = resolveImageAiConfig();
  if (!config) {
    throw new RavaluxeIntegrationError(
      'OpenAI image generation connected nahi hai. Server par OPENAI_API_KEY set karein ya photo manually upload karein.',
    );
  }

  const productId = typeof payload.product_id === 'string' ? payload.product_id.trim() : '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
    throw new RavaluxeIntegrationError('Pehle product chunein.');
  }
  const mode = payload.mode === 'edit' ? 'edit' : payload.mode === 'generate' ? 'generate' : '';
  if (!mode) throw new RavaluxeIntegrationError('Image mode sahi nahi hai.');
  const prompt = typeof payload.prompt === 'string' ? payload.prompt.trim().slice(0, 4000) : '';
  if (!prompt) throw new RavaluxeIntegrationError('Image ka prompt likhein.');
  const rawUsage = typeof payload.usage === 'string' ? payload.usage.trim() : '';
  const usage: MediaUsage = (MEDIA_USAGES as readonly string[]).includes(rawUsage)
    ? (rawUsage as MediaUsage)
    : 'website_main';
  const rawSize = typeof payload.size === 'string' ? payload.size.trim() : '1024x1024';
  const size = ALLOWED_SIZES.has(rawSize) ? rawSize : '1024x1024';
  const rawQuality = typeof payload.quality === 'string' ? payload.quality.trim() : 'auto';
  const quality = ALLOWED_QUALITIES.has(rawQuality) ? rawQuality : 'auto';

  const admin = getSupabaseAdmin();
  const { data: productData, error: productError } = await admin
    .from('ravaluxe_products')
    .select('id, sku')
    .eq('id', productId)
    .maybeSingle();
  if (productError) fail(productError);
  if (!productData) throw new RavaluxeIntegrationError('Product nahi mila.');
  const sku = typeof productData.sku === 'string' ? productData.sku : 'product';

  let sourceDataUrl: string | null = null;
  if (mode === 'edit') {
    const sourceId = typeof payload.source_media_id === 'string' ? payload.source_media_id.trim() : '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sourceId)) {
      throw new RavaluxeIntegrationError('Edit ke liye uploaded source photo chunein.');
    }
    const { data: sourceData, error: sourceError } = await admin
      .from('ravaluxe_media')
      .select('id, product_id, storage_path, external_url, mime_type, size_bytes')
      .eq('id', sourceId)
      .eq('product_id', productId)
      .maybeSingle();
    if (sourceError) fail(sourceError);
    if (!sourceData) throw new RavaluxeIntegrationError('Source photo is product mein nahi mili.');
    const storagePath = typeof sourceData.storage_path === 'string' ? sourceData.storage_path.trim() : '';
    if (!storagePath) {
      throw new RavaluxeIntegrationError(
        'Sirf Ravaluxe mein uploaded photo AI edit ho sakti hai. External link photo pehle download karke upload karein.',
      );
    }
    const mime = typeof sourceData.mime_type === 'string' ? sourceData.mime_type.toLowerCase() : '';
    if (!ALLOWED_SOURCE_TYPES.has(mime)) {
      throw new RavaluxeIntegrationError('AI edit ke liye sirf JPG, PNG ya WEBP photo use karein.');
    }
    const declaredBytes = typeof sourceData.size_bytes === 'number' ? sourceData.size_bytes : 0;
    if (declaredBytes > MAX_SOURCE_BYTES) {
      throw new RavaluxeIntegrationError('Source photo 10 MB se choti honi chahiye.');
    }

    const { data: blob, error: downloadError } = await admin.storage.from(RAVALUXE_BUCKET).download(storagePath);
    if (downloadError || !blob) {
      console.error('Ravaluxe AI image source download failed:', downloadError?.message ?? 'empty file');
      throw new RavaluxeIntegrationError('Source photo storage se load nahi hui. Dobara upload karke try karein.');
    }
    if (blob.size <= 0) throw new RavaluxeIntegrationError('Source photo khali hai. Dobara upload karke try karein.');
    if (blob.size > MAX_SOURCE_BYTES) {
      throw new RavaluxeIntegrationError('Source photo 10 MB se choti honi chahiye.');
    }
    const bytes = Buffer.from(await blob.arrayBuffer());
    sourceDataUrl = `data:${mime};base64,${bytes.toString('base64')}`;
  }

  const requestBody: Record<string, unknown> = {
    model: config.model,
    prompt,
    n: 1,
    size,
    quality,
    output_format: 'png',
    background: 'auto',
  };
  if (sourceDataUrl) requestBody.images = [{ image_url: sourceDataUrl }];

  const endpoint = `${config.baseUrl}/images/${mode === 'edit' ? 'edits' : 'generations'}`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new RavaluxeIntegrationError(
      timedOut
        ? 'AI image service ne waqt laga diya. Chhota prompt ya "low" quality try karein.'
        : 'AI image service se rabta nahi ho raha. Internet aur OpenAI settings check karein.',
    );
  }

  if (!response.ok) {
    const rawText = await response.text().catch(() => '');
    const upstream = extractApiErrorMessage(rawText);
    console.error(`Ravaluxe image AI error (${response.status}):`, upstream);
    if (response.status === 401 || response.status === 403) {
      throw new RavaluxeIntegrationError('OpenAI image API key galat lag rahi hai. Server settings check karein.');
    }
    if (response.status === 429) {
      throw new RavaluxeIntegrationError('OpenAI image limit ya credit filhaal poori hai. Thori der baad ya billing check karke try karein.');
    }
    if (response.status === 400) {
      throw new RavaluxeIntegrationError(
        `OpenAI ne image request reject kar di${upstream ? `: ${upstream}` : '.'} Prompt ya source photo badal kar try karein.`,
      );
    }
    if (response.status >= 500) {
      throw new RavaluxeIntegrationError('OpenAI image service filhaal masroof hai. Thori der baad try karein.');
    }
    throw new RavaluxeIntegrationError(
      `OpenAI se image nahi mili (HTTP ${response.status})${upstream ? `: ${upstream}` : '.'}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new RavaluxeIntegrationError('OpenAI se ghalat jawab aaya. Dobara try karein.');
  }
  if (!isRecord(parsed)) throw new RavaluxeIntegrationError('OpenAI se ghalat jawab aaya. Dobara try karein.');
  const firstImage = Array.isArray(parsed.data) ? parsed.data[0] : null;
  const b64 = isRecord(firstImage) && typeof firstImage.b64_json === 'string' ? firstImage.b64_json : '';
  if (!b64) throw new RavaluxeIntegrationError('OpenAI ne image data nahi bheja. Dobara try karein.');

  const rawFormat = typeof parsed.output_format === 'string' ? parsed.output_format.toLowerCase() : 'png';
  const format = rawFormat === 'jpg' ? 'jpeg' : rawFormat;
  const outputFormat = OUTPUT_FORMATS[format];
  if (!outputFormat) {
    throw new RavaluxeIntegrationError('OpenAI ne aisi image format bheji jo support nahi hoti. Dobara try karein.');
  }
  const bytes = Buffer.from(b64, 'base64');
  if (bytes.length === 0) throw new RavaluxeIntegrationError('OpenAI se khali image aayi. Dobara try karein.');

  const safeSku = sku.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'product';
  const actionLabel = mode === 'edit' ? 'edited' : 'generated';
  const fileName = `ai-${actionLabel}-${safeSku}-${Date.now()}.${outputFormat.ext}`.slice(0, 200);
  const storagePath = `products/${productId}/${randomUUID()}.${outputFormat.ext}`;

  const { error: uploadError } = await admin.storage.from(RAVALUXE_BUCKET).upload(storagePath, bytes, {
    contentType: outputFormat.mime,
    upsert: false,
    cacheControl: '3600',
  });
  if (uploadError) {
    console.error('Ravaluxe AI image upload failed:', uploadError.message);
    throw new RavaluxeIntegrationError(RAVALUXE_MEDIA_ERROR);
  }

  const notes = `AI ${mode === 'edit' ? 'edit' : 'generated'} (${config.model}): ${prompt}`.slice(0, 1000);
  const { data: inserted, error: insertError } = await admin
    .from('ravaluxe_media')
    .insert({
      product_id: productId,
      sourcing_id: null,
      order_id: null,
      usage,
      variant: 'edited',
      is_approved: false,
      storage_path: storagePath,
      external_url: null,
      file_name: fileName,
      mime_type: outputFormat.mime,
      size_bytes: bytes.length,
      notes,
    })
    .select('id')
    .single();
  if (insertError) {
    await admin.storage.from(RAVALUXE_BUCKET).remove([storagePath]).catch(() => undefined);
    fail(insertError);
  }
  const mediaId = isRecord(inserted) && typeof inserted.id === 'string' ? inserted.id : '';
  if (!mediaId) {
    await admin.storage.from(RAVALUXE_BUCKET).remove([storagePath]).catch(() => undefined);
    throw new RavaluxeIntegrationError('AI image save nahi hui. Dobara try karein.');
  }

  await logActivity(
    mode === 'edit' ? 'image_ai_edit' : 'image_ai_generate',
    'product',
    productId,
    `${sku} ke liye AI ${mode === 'edit' ? 'edited' : 'generated'} photo bani; approval pending.`,
  );
  return {
    mediaId,
    message:
      mode === 'edit'
        ? 'AI edited photo ban gayi aur Not approved media mein save hui. Preview check karke Approve karein.'
        : 'AI ne nayi photo banayi aur Not approved media mein save ki. Preview check karke Approve karein.',
  };
}
