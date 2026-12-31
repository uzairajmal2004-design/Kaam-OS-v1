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

const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_OPENAI_MODEL = 'gpt-image-2.6-flare';
const DEFAULT_FAL_BASE_URL = 'https://fal.run';
const DEFAULT_FAL_FAST_MODEL = 'fal-ai/flux/schnell';
const DEFAULT_FAL_HIGH_MODEL = 'fal-ai/flux/dev';
const DEFAULT_FAL_EDIT_MODEL = 'fal-ai/flux-pro/kontext';
const FAL_BILLING_URL = 'https://api.fal.ai/v1/account/billing?expand=credits';
const REQUEST_TIMEOUT_MS = 50000;
const DOWNLOAD_TIMEOUT_MS = 30000;
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 25 * 1024 * 1024;
const ALLOWED_SOURCE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_SIZES = new Set(['auto', '1024x1024', '1024x1536', '1536x1024']);
const ALLOWED_QUALITIES = new Set(['auto', 'low', 'medium', 'high']);

type OutputFormat = { mime: string; ext: string };

const OUTPUT_FORMATS: Record<string, OutputFormat> = {
  png: { mime: 'image/png', ext: 'png' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  webp: { mime: 'image/webp', ext: 'webp' },
};

const MIME_FORMATS: Record<string, OutputFormat> = {
  'image/png': OUTPUT_FORMATS.png,
  'image/jpeg': OUTPUT_FORMATS.jpeg,
  'image/webp': OUTPUT_FORMATS.webp,
};

type OpenAiConfig = {
  provider: 'openai';
  apiKey: string;
  baseUrl: string;
  model: string;
};

type FalConfig = {
  provider: 'fal';
  apiKey: string;
  baseUrl: string;
  fastModel: string;
  highModel: string;
  editModel: string;
};

type ImageAiConfig = OpenAiConfig | FalConfig;

type ImageRequestArgs = {
  mode: 'generate' | 'edit';
  prompt: string;
  size: string;
  quality: string;
  sourceInput: string | null;
};

type GeneratedImage = {
  bytes: Buffer;
  format: OutputFormat;
  providerName: string;
  model: string;
};

function normalizeBaseUrl(raw: string, fallback: string): string {
  let value = raw.trim() || fallback;
  value = value.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  return value;
}

function resolveImageAiConfig(): ImageAiConfig | null {
  const preference = (process.env.IMAGE_AI_PROVIDER ?? '').trim().toLowerCase();
  const falKey = (process.env.FAL_KEY ?? '').trim();
  const openAiKey = (process.env.OPENAI_API_KEY ?? '').trim();

  const buildOpenAi = (apiKey: string): OpenAiConfig => ({
    provider: 'openai',
    apiKey,
    baseUrl: normalizeBaseUrl(process.env.OPENAI_BASE_URL ?? '', DEFAULT_OPENAI_BASE_URL),
    model: (process.env.OPENAI_IMAGE_MODEL ?? '').trim() || DEFAULT_OPENAI_MODEL,
  });

  const buildFal = (apiKey: string): FalConfig => {
    const override = (process.env.FAL_IMAGE_MODEL ?? '').trim();
    const fastModel = override || DEFAULT_FAL_FAST_MODEL;
    const highModel = override || (process.env.FAL_IMAGE_HIGH_MODEL ?? '').trim() || DEFAULT_FAL_HIGH_MODEL;
    return {
      provider: 'fal',
      apiKey,
      baseUrl: normalizeBaseUrl(process.env.FAL_BASE_URL ?? '', DEFAULT_FAL_BASE_URL),
      fastModel,
      highModel,
      editModel: (process.env.FAL_IMAGE_EDIT_MODEL ?? '').trim() || DEFAULT_FAL_EDIT_MODEL,
    };
  };

  if (preference === 'fal') return falKey ? buildFal(falKey) : null;
  if (preference === 'openai') return openAiKey ? buildOpenAi(openAiKey) : null;
  if (falKey) return buildFal(falKey);
  if (openAiKey) return buildOpenAi(openAiKey);
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function redactSecret(text: string, secret: string): string {
  if (!secret) return text;
  return text.split(secret).join('[redacted]');
}

function safeUpstreamMessage(text: string, secret: string): string {
  const clean = redactSecret(text, secret).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return clean.slice(0, 240);
}

function extractApiErrorMessage(rawText: string, secret: string): string {
  const finish = (value: string) => safeUpstreamMessage(value, secret);
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (isRecord(parsed)) {
      const error = parsed.error;
      if (isRecord(error) && typeof error.message === 'string') return finish(error.message);
      if (typeof error === 'string') return finish(error);
      if (typeof parsed.detail === 'string') return finish(parsed.detail);
      if (Array.isArray(parsed.detail)) {
        const details = parsed.detail
          .map((item) => {
            if (isRecord(item) && typeof item.msg === 'string') return item.msg;
            return typeof item === 'string' ? item : '';
          })
          .filter(Boolean)
          .join('; ');
        if (details) return finish(details);
      }
      if (typeof parsed.message === 'string') return finish(parsed.message);
    }
  } catch {
    // Fall through to the raw response snippet.
  }
  return finish(rawText);
}

function sniffImageMime(bytes: Buffer): string | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function mapFalImageSize(size: string): 'square_hd' | { width: number; height: number } {
  if (size === '1024x1536') return { width: 1024, height: 1536 };
  if (size === '1536x1024') return { width: 1536, height: 1024 };
  return 'square_hd';
}

function mapFalAspectRatio(size: string): string | null {
  if (size === '1024x1024') return '1:1';
  if (size === '1024x1536') return '2:3';
  if (size === '1536x1024') return '3:2';
  return null;
}

function selectFalGeneration(config: FalConfig, quality: string): { model: string; steps: number | null } {
  if (quality === 'high') {
    const isDefaultHigh = config.highModel === DEFAULT_FAL_HIGH_MODEL && config.fastModel !== config.highModel;
    return { model: config.highModel, steps: isDefaultHigh ? 28 : null };
  }
  const isDefaultFast = config.fastModel === DEFAULT_FAL_FAST_MODEL;
  return { model: config.fastModel, steps: isDefaultFast ? (quality === 'low' ? 2 : 4) : null };
}

function describeFalModels(config: FalConfig): string {
  return config.fastModel === config.highModel
    ? config.fastModel
    : `${config.fastModel} (auto/low/medium) / ${config.highModel} (high)`;
}

async function getOpenAiImageStatus(config: OpenAiConfig): Promise<{
  configured: boolean;
  connected: boolean;
  message: string;
}> {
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

async function getFalImageStatus(config: FalConfig): Promise<{
  configured: boolean;
  connected: boolean;
  message: string;
}> {
  try {
    const response = await fetch(FAL_BILLING_URL, {
      method: 'GET',
      headers: { Authorization: `Key ${config.apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (response.status === 401) {
      return {
        configured: true,
        connected: false,
        message: 'Fal.ai key galat ya invalid hai. FAL_KEY check karein.',
      };
    }
    if (response.status === 403) {
      let keyAccepted = false;
      try {
        const modelsResponse = await fetch('https://api.fal.ai/v1/models?limit=1', {
          method: 'GET',
          headers: { Authorization: `Key ${config.apiKey}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(6000),
          cache: 'no-store',
        });
        keyAccepted = modelsResponse.ok;
      } catch {
        keyAccepted = false;
      }
      return {
        configured: true,
        connected: keyAccepted,
        message: keyAccepted
          ? `Fal.ai key valid hai, lekin is key mein billing read permission nahi, is liye balance yahan nahi dikhega. Fal dashboard par credits check karein; balance khatam ho to generation par error aayega. Generate: ${describeFalModels(config)}; Edit: ${config.editModel}.`
          : 'Fal.ai key configured hai, lekin status/permission check fail hua. FAL_KEY permissions aur Fal dashboard credits check karein.',
      };
    }
    if (!response.ok) {
      return {
        configured: true,
        connected: false,
        message: `Fal.ai status check nahi ho saka (HTTP ${response.status}). Baad mein try karein; image request fail ho to FAL_KEY aur credits check karein.`,
      };
    }
    let parsed: unknown = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
    const username = isRecord(parsed) && typeof parsed.username === 'string' ? parsed.username.trim() : '';
    const credits = isRecord(parsed) && isRecord(parsed.credits) ? parsed.credits : null;
    const balance = credits && typeof credits.current_balance === 'number' ? credits.current_balance : null;
    const currency = credits && typeof credits.currency === 'string' ? credits.currency : 'USD';
    const balanceText =
      balance !== null && Number.isFinite(balance) ? ` Balance: ${balance.toFixed(2)} ${currency}.` : '';
    return {
      configured: true,
      connected: true,
      message: `Fal.ai connected hai${username ? ` (${username})` : ''}. Generate: ${describeFalModels(config)}; Edit: ${config.editModel}.${balanceText} Generated/edited photo Not approved media mein save hogi; approve aap karenge.`,
    };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return {
      configured: true,
      connected: false,
      message: timedOut
        ? 'Fal.ai status check ne waqt laga diya. Baad mein try karein.'
        : 'Fal.ai se rabta nahi ho raha. Internet aur FAL_BASE_URL check karein.',
    };
  }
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
      message:
        'AI image generation connected nahi hai. Server env mein FAL_KEY (recommended) ya OPENAI_API_KEY add karein; tab tak original/edited photos manually upload karein.',
    };
  }
  if (config.provider === 'fal') return getFalImageStatus(config);
  return getOpenAiImageStatus(config);
}

async function requestOpenAiImage(config: OpenAiConfig, args: ImageRequestArgs): Promise<GeneratedImage> {
  const requestBody: Record<string, unknown> = {
    model: config.model,
    prompt: args.prompt,
    n: 1,
    size: args.size,
    quality: args.quality,
    output_format: 'png',
    background: 'auto',
  };
  if (args.mode === 'edit') {
    if (!args.sourceInput) throw new RavaluxeIntegrationError('Edit ke liye source photo nahi mili.');
    requestBody.images = [{ image_url: args.sourceInput }];
  }

  const endpoint = `${config.baseUrl}/images/${args.mode === 'edit' ? 'edits' : 'generations'}`;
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
    const upstream = extractApiErrorMessage(rawText, config.apiKey);
    console.error(`Ravaluxe OpenAI image error (${response.status}):`, upstream);
    if (response.status === 401 || response.status === 403) {
      throw new RavaluxeIntegrationError('OpenAI image API key galat lag rahi hai. Server settings check karein.');
    }
    if (response.status === 429) {
      throw new RavaluxeIntegrationError(
        'OpenAI image limit ya credit filhaal poori hai. Thori der baad ya billing check karke try karein.',
      );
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
  const formatKey = rawFormat === 'jpg' ? 'jpeg' : rawFormat;
  const outputFormat = OUTPUT_FORMATS[formatKey];
  if (!outputFormat) {
    throw new RavaluxeIntegrationError('OpenAI ne aisi image format bheji jo support nahi hoti. Dobara try karein.');
  }
  const bytes = Buffer.from(b64, 'base64');
  if (bytes.length === 0) throw new RavaluxeIntegrationError('OpenAI se khali image aayi. Dobara try karein.');

  return { bytes, format: outputFormat, providerName: 'OpenAI', model: config.model };
}

async function requestFalImage(config: FalConfig, args: ImageRequestArgs): Promise<GeneratedImage> {
  const isEdit = args.mode === 'edit';
  const generation = isEdit ? null : selectFalGeneration(config, args.quality);
  const model = isEdit ? config.editModel : generation!.model;
  const aspectRatio = isEdit ? mapFalAspectRatio(args.size) : null;

  let requestBody: Record<string, unknown>;
  if (isEdit) {
    if (!args.sourceInput) throw new RavaluxeIntegrationError('Edit ke liye source photo nahi mili.');
    requestBody = {
      prompt: args.prompt,
      image_url: args.sourceInput,
      num_images: 1,
      output_format: 'png',
      sync_mode: false,
      ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
    };
  } else {
    requestBody = {
      prompt: args.prompt,
      image_size: mapFalImageSize(args.size),
      num_images: 1,
      output_format: 'png',
      sync_mode: false,
      enable_safety_checker: true,
      ...(generation!.steps !== null ? { num_inference_steps: generation!.steps } : {}),
    };
  }

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/${model.replace(/^\/+/, '')}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Key ${config.apiKey}`,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new RavaluxeIntegrationError(
      timedOut
        ? 'Fal.ai image service ne waqt laga diya. Chhota prompt ya "low" quality try karein.'
        : 'Fal.ai image service se rabta nahi ho raha. Internet aur FAL_BASE_URL check karein.',
    );
  }

  if (!response.ok) {
    const rawText = await response.text().catch(() => '');
    const upstream = extractApiErrorMessage(rawText, config.apiKey);
    console.error(`Ravaluxe Fal image error (${response.status}):`, upstream);
    if (response.status === 401) {
      throw new RavaluxeIntegrationError('Fal.ai key galat ya invalid hai. Server settings mein FAL_KEY check karein.');
    }
    if (response.status === 402) {
      throw new RavaluxeIntegrationError(
        'Fal.ai account mein balance/credits khatam hain. Fal dashboard mein billing check karke credits add karein.',
      );
    }
    if (response.status === 403) {
      if (/exhausted|balance|credit|locked|top.?up/i.test(upstream)) {
        throw new RavaluxeIntegrationError(
          'Fal.ai account ka balance khatam hai ya account locked hai. Fal dashboard par credits top-up karein, phir dobara try karein.',
        );
      }
      throw new RavaluxeIntegrationError(
        'Fal.ai key ko is model ki permission nahi hai ya account access block hai. FAL_KEY permissions check karein.',
      );
    }
    if (response.status === 429) {
      throw new RavaluxeIntegrationError(
        'Fal.ai rate limit ya credits ki wajah se request ruk gayi. Thori der baad ya billing check karke try karein.',
      );
    }
    if (response.status === 400 || response.status === 422) {
      throw new RavaluxeIntegrationError(
        `Fal.ai ne image request reject kar di${upstream ? `: ${upstream}` : '.'} Prompt, size ya source photo badal kar try karein.`,
      );
    }
    if (response.status >= 500) {
      throw new RavaluxeIntegrationError('Fal.ai image service filhaal masroof hai. Thori der baad try karein.');
    }
    throw new RavaluxeIntegrationError(
      `Fal.ai se image nahi mili (HTTP ${response.status})${upstream ? `: ${upstream}` : '.'}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new RavaluxeIntegrationError('Fal.ai se ghalat jawab aaya. Dobara try karein.');
  }
  if (!isRecord(parsed)) throw new RavaluxeIntegrationError('Fal.ai se ghalat jawab aaya. Dobara try karein.');
  const images = Array.isArray(parsed.images) ? parsed.images : [];
  const firstImage = images[0];
  const imageUrl = isRecord(firstImage) && typeof firstImage.url === 'string' ? firstImage.url.trim() : '';
  if (!/^https?:\/\//i.test(imageUrl)) {
    throw new RavaluxeIntegrationError('Fal.ai ne image URL nahi bheji. Dobara try karein.');
  }

  let imageResponse: Response;
  try {
    imageResponse = await fetch(imageUrl, {
      method: 'GET',
      headers: { Accept: 'image/*' },
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new RavaluxeIntegrationError(
      timedOut
        ? 'Fal.ai ne image banayi lekin download mein waqt laga diya. Dobara try karein.'
        : 'Fal.ai se bani image download nahi ho rahi. Internet check karke dobara try karein.',
    );
  }
  if (!imageResponse.ok) {
    console.error(`Ravaluxe Fal image download error (${imageResponse.status})`);
    throw new RavaluxeIntegrationError('Fal.ai ne image banayi lekin download nahi ho saki. Dobara try karein.');
  }
  const bytes = Buffer.from(await imageResponse.arrayBuffer());
  if (bytes.length === 0) throw new RavaluxeIntegrationError('Fal.ai se khali image aayi. Dobara try karein.');
  if (bytes.length > MAX_OUTPUT_BYTES) {
    throw new RavaluxeIntegrationError('Fal.ai se aayi image bohot bari hai. Dobara try karein.');
  }

  const contentType = (imageResponse.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const declaredType =
    isRecord(firstImage) && typeof firstImage.content_type === 'string'
      ? firstImage.content_type.trim().toLowerCase()
      : '';
  const mime = sniffImageMime(bytes) ?? MIME_FORMATS[contentType]?.mime ?? MIME_FORMATS[declaredType]?.mime ?? '';
  const outputFormat = mime ? MIME_FORMATS[mime] : undefined;
  if (!outputFormat) {
    throw new RavaluxeIntegrationError('Fal.ai ne aisi image bheji jo JPG, PNG ya WEBP mein nahi hai. Dobara try karein.');
  }
  return { bytes, format: outputFormat, providerName: 'Fal.ai', model };
}

export async function generateOrEditProductImage(payload: Record<string, unknown>): Promise<{
  mediaId: string;
  message: string;
}> {
  const config = resolveImageAiConfig();
  if (!config) {
    throw new RavaluxeIntegrationError(
      'AI image generation connected nahi hai. Server par FAL_KEY (ya OPENAI_API_KEY) set karein ya photo manually upload karein.',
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

  let sourceInput: string | null = null;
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

    if (config.provider === 'openai') {
      const bytes = Buffer.from(await blob.arrayBuffer());
      sourceInput = `data:${mime};base64,${bytes.toString('base64')}`;
    } else {
      const { data: signedData, error: signedError } = await admin
        .storage.from(RAVALUXE_BUCKET)
        .createSignedUrl(storagePath, 900);
      const signedUrl = signedData && typeof signedData.signedUrl === 'string' ? signedData.signedUrl.trim() : '';
      if (signedError || !signedUrl) {
        console.error('Ravaluxe AI image source signed URL failed:', signedError?.message ?? 'empty url');
        throw new RavaluxeIntegrationError('Source photo ka temporary link nahi ban saka. Dobara upload karke try karein.');
      }
      sourceInput = signedUrl;
    }
  }

  const result =
    config.provider === 'fal'
      ? await requestFalImage(config, { mode, prompt, size, quality, sourceInput })
      : await requestOpenAiImage(config, { mode, prompt, size, quality, sourceInput });

  const safeSku = sku.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'product';
  const actionLabel = mode === 'edit' ? 'edited' : 'generated';
  const fileName = `ai-${actionLabel}-${safeSku}-${Date.now()}.${result.format.ext}`.slice(0, 200);
  const storagePath = `products/${productId}/${randomUUID()}.${result.format.ext}`;

  const { error: uploadError } = await admin.storage.from(RAVALUXE_BUCKET).upload(storagePath, result.bytes, {
    contentType: result.format.mime,
    upsert: false,
    cacheControl: '3600',
  });
  if (uploadError) {
    console.error('Ravaluxe AI image upload failed:', uploadError.message);
    throw new RavaluxeIntegrationError(RAVALUXE_MEDIA_ERROR);
  }

  const notes = `AI ${mode === 'edit' ? 'edit' : 'generated'} (${result.providerName}: ${result.model}): ${prompt}`.slice(0, 1000);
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
      mime_type: result.format.mime,
      size_bytes: result.bytes.length,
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
