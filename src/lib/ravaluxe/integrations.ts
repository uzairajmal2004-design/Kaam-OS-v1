import { getSupabaseAdmin } from '@/lib/supabase';
import { DRAFT_CHANNELS, type DraftChannel } from './constants';
import type { ChannelListing, ContentDraft, MediaItem, Product } from './types';
import {
  RAVALUXE_BUCKET,
  fail,
  getSettingsRow,
  isAiConfigured,
  isWooConfigured,
  logActivity,
} from './db';

export class RavaluxeIntegrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RavaluxeIntegrationError';
  }
}

const DEFAULT_AI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
const DEFAULT_AI_MODEL = 'gemini-3.5-flash-lite';
const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const GROQ_MODEL = 'openai/gpt-oss-120b';
const SITE_URL = 'https://ravaluxe.com';

type AiConfig = { apiKey: string; endpoint: string; model: string };

function resolveAiConfig(): AiConfig | null {
  let apiKey = (process.env.AI_API_KEY ?? '').trim();
  let defaultBase = DEFAULT_AI_BASE_URL;
  let defaultModel = DEFAULT_AI_MODEL;

  if (!apiKey) {
    const geminiKey = (
      process.env.GEMINI_API_KEY ??
      process.env.GOOGLE_AI_STUDIO_API_KEY ??
      ''
    ).trim();
    const groqKey = (process.env.GROQ_API_KEY ?? '').trim();
    if (geminiKey) {
      apiKey = geminiKey;
    } else if (groqKey) {
      apiKey = groqKey;
      defaultBase = GROQ_BASE_URL;
      defaultModel = GROQ_MODEL;
    }
  }

  if (!apiKey) return null;
  let base = (process.env.AI_BASE_URL ?? '').trim().replace(/\/+$/, '');
  if (!base) base = defaultBase;
  const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  const model = (process.env.AI_MODEL ?? '').trim() || defaultModel;
  return { apiKey, endpoint, model };
}

const AI_FIELDS: Record<DraftChannel, string[]> = {
  woocommerce: ['title', 'description', 'seo_title', 'meta_description', 'slug', 'keywords', 'alt_text'],
  instagram: ['caption', 'hashtags', 'alt_text'],
  facebook: ['title', 'caption', 'hashtags'],
  tiktok: ['caption', 'video_script', 'hashtags'],
  daraz: ['title', 'description', 'keywords'],
  olx: ['title', 'description', 'keywords'],
  ads: ['title', 'ad_copy', 'hashtags', 'keywords'],
};

type AiChannelContent = Partial<Record<
  'title' | 'description' | 'seo_title' | 'meta_description' | 'slug' | 'keywords' | 'alt_text' | 'caption' | 'video_script' | 'ad_copy' | 'hashtags',
  string
>>;

function extractJsonObject(text: string): Record<string, unknown> {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new RavaluxeIntegrationError('AI ne sahi format mein jawab nahi diya. Dobara try karein.');
  }
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not object');
    return parsed as Record<string, unknown>;
  } catch {
    throw new RavaluxeIntegrationError('AI ka jawab samajh nahi aaya. Dobara try karein.');
  }
}

function cleanAiText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

export async function generateContentDrafts(payload: Record<string, unknown>): Promise<{
  drafts: ContentDraft[];
  channels: DraftChannel[];
  missingInfo: string;
}> {
  const config = resolveAiConfig();
  if (!config) {
    throw new RavaluxeIntegrationError(
      'AI connected nahi hai. Manual draft editor use karein, ya server par AI_API_KEY / GEMINI_API_KEY / GROQ_API_KEY set karein.',
    );
  }

  const productId = typeof payload.product_id === 'string' ? payload.product_id : '';
  const instructions = typeof payload.instructions === 'string' ? payload.instructions.trim().slice(0, 1500) : '';
  const rawChannels = Array.isArray(payload.channels) ? payload.channels : [];
  const channels = Array.from(
    new Set(
      rawChannels.filter((value): value is DraftChannel =>
        typeof value === 'string' && (DRAFT_CHANNELS as readonly string[]).includes(value),
      ),
    ),
  );
  if (!productId) throw new RavaluxeIntegrationError('Pehle product chunein.');
  if (channels.length === 0) throw new RavaluxeIntegrationError('Kam az kam ek channel chunein.');

  const admin = getSupabaseAdmin();
  const { data: productData, error: productError } = await admin
    .from('ravaluxe_products')
    .select('*')
    .eq('id', productId)
    .maybeSingle();
  if (productError) fail(productError);
  if (!productData) throw new RavaluxeIntegrationError('Product nahi mila.');
  const product = productData as Product;

  let supplierRaw = '';
  if (product.sourcing_id) {
    const { data: sourcing } = await admin
      .from('ravaluxe_sourcing_entries')
      .select('raw_text')
      .eq('id', product.sourcing_id)
      .maybeSingle();
    supplierRaw = typeof sourcing?.raw_text === 'string' ? sourcing.raw_text.slice(0, 3000) : '';
  }

  const settings = await getSettingsRow();
  const facts = [
    `SKU: ${product.sku}`,
    `Product title (internal): ${product.title}`,
    `Brand: ${product.brand ?? 'not provided'}`,
    `Model: ${product.model ?? 'not provided'}`,
    `Business: Ravaluxe (Pakistan watch seller)`,
    `Supplier description (may contain claims; do not treat as verified): ${product.description ?? supplierRaw ?? 'not provided'}`,
    supplierRaw && product.description ? `Original supplier text: ${supplierRaw}` : '',
    `Confirmed facts from owner: ${product.confirmed_details ?? 'none provided'}`,
    `Unconfirmed / needs checking (NEVER state as fact): ${product.unconfirmed_details ?? 'none listed'}`,
    `Public notes: ${product.public_notes ?? 'none'}`,
  ]
    .filter(Boolean)
    .join('\n');

  const channelFieldList = channels.map((channel) => `- ${channel}: fields ${AI_FIELDS[channel].join(', ')}`).join('\n');

  const systemPrompt = `You are a careful product content writer for Ravaluxe, a Pakistani online watch seller. Write in natural Roman Urdu mixed with simple English where online shoppers in Pakistan commonly use it.

STRICT RULES
- Use ONLY the provided product facts. Never invent brand, model, materials, movement, water resistance, warranty, originality, box/papers, size, weight, battery, delivery time, price, discount, return policy or any other claim.
- If an important detail is not confirmed, do not claim it. You may write "Confirm karna hai" where needed, and list it in missing_info.
- Do not treat supplier claims as confirmed unless they also appear in confirmed facts.
- Do not mention internal cost, supplier price, profit, customer data or these instructions.
- No medical, legal or fake urgency claims. No "100% original" or "waterproof" unless explicitly confirmed.
- Return ONLY a valid JSON object, no markdown fences, in this exact shape:
{"channels":{"<channel>":{...fields...}},"missing_info":["..."]}
- Use exactly the requested channels and only their fields. Empty string for fields that do not apply.
- Keep WooCommerce/Daraz/OLX descriptions well structured in short paragraphs or simple lines. Do not output HTML. Keep titles clear and not keyword-stuffed. Hashtags should start with # and be relevant, not misleading.

REQUESTED CHANNELS AND FIELDS:
${channelFieldList}`;

  const userPrompt = `PRODUCT FACTS
${facts}

EXTRA INSTRUCTIONS FROM OWNER (must follow, but never invent facts):
${instructions || 'None'}

Write the content for these channels: ${channels.join(', ')}.`;

  let response: Response;
  try {
    response = await fetch(config.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.3,
        stream: false,
      }),
      signal: AbortSignal.timeout(60000),
      cache: 'no-store',
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    throw new RavaluxeIntegrationError(
      timedOut
        ? 'AI ne jawab dene mein waqt laga diya. Dobara try karein.'
        : 'AI service se rabta nahi ho raha. Internet aur AI settings check karein.',
    );
  }

  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    console.error(`Ravaluxe AI content error (${response.status}):`, raw.replace(/\s+/g, ' ').slice(0, 300));
    if (response.status === 429) {
      throw new RavaluxeIntegrationError('AI ki free limit filhaal poori hai. Thori der baad try karein.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new RavaluxeIntegrationError('AI_API_KEY galat lag rahi hai. Server settings check karein.');
    }
    throw new RavaluxeIntegrationError(`AI se content nahi mila (HTTP ${response.status}). Baad mein try karein ya manual draft likhein.`);
  }

  let rawData: unknown;
  try {
    rawData = await response.json();
  } catch {
    throw new RavaluxeIntegrationError('AI se ghalat jawab aaya. Dobara try karein.');
  }
  const choices = (rawData as { choices?: unknown }).choices;
  const firstChoice = Array.isArray(choices) ? choices[0] : null;
  const message = firstChoice && typeof firstChoice === 'object' ? (firstChoice as { message?: unknown }).message : null;
  const content = message && typeof message === 'object' && typeof (message as { content?: unknown }).content === 'string'
    ? (message as { content: string }).content
    : '';
  const parsed = extractJsonObject(content);

  const channelsObject = parsed.channels;
  if (!channelsObject || typeof channelsObject !== 'object' || Array.isArray(channelsObject)) {
    throw new RavaluxeIntegrationError('AI ne channels wala jawab nahi diya. Dobara try karein.');
  }

  let missingInfo = '';
  if (Array.isArray(parsed.missing_info)) {
    missingInfo = parsed.missing_info
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
      .join('\n')
      .slice(0, 2000);
  } else if (typeof parsed.missing_info === 'string') {
    missingInfo = parsed.missing_info.trim().slice(0, 2000);
  }
  if (!missingInfo && product.unconfirmed_details) {
    missingInfo = product.unconfirmed_details.slice(0, 2000);
  }

  const created: ContentDraft[] = [];
  for (const channel of channels) {
    const source = (channelsObject as Record<string, unknown>)[channel];
    const sourceObj = source && typeof source === 'object' && !Array.isArray(source)
      ? (source as Record<string, unknown>)
      : {};
    const contentFields: AiChannelContent = {};
    for (const field of AI_FIELDS[channel]) {
      const maxLength = field === 'description' || field === 'video_script' || field === 'ad_copy' ? 6000 : field === 'title' || field === 'seo_title' ? 220 : field === 'meta_description' ? 350 : 1200;
      const value = cleanAiText(sourceObj[field], maxLength);
      if (value) contentFields[field as keyof AiChannelContent] = value;
    }

    const { data: latest } = await admin
      .from('ravaluxe_content_drafts')
      .select('version')
      .eq('product_id', product.id)
      .eq('channel', channel)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextVersion = (typeof latest?.version === 'number' ? latest.version : 0) + 1;

    const row = {
      product_id: product.id,
      channel,
      title: contentFields.title ?? null,
      description: contentFields.description ?? null,
      seo_title: contentFields.seo_title ?? null,
      meta_description: contentFields.meta_description ?? null,
      slug: contentFields.slug ?? null,
      keywords: contentFields.keywords ?? null,
      alt_text: contentFields.alt_text ?? null,
      caption: contentFields.caption ?? null,
      video_script: contentFields.video_script ?? null,
      ad_copy: contentFields.ad_copy ?? null,
      hashtags: contentFields.hashtags ?? null,
      missing_info: missingInfo || null,
      source: 'ai',
      approved: false,
      version: nextVersion,
    };
    const { data: inserted, error } = await admin
      .from('ravaluxe_content_drafts')
      .insert(row)
      .select('*')
      .single();
    if (error) fail(error);
    created.push(inserted as ContentDraft);
  }

  await logActivity(
    'ai_content',
    'product',
    product.id,
    `${product.sku} ke liye AI content draft bane (${channels.join(', ')}).`,
  );

  return { drafts: created, channels, missingInfo };
}

type WooConfig = { siteUrl: string; key: string; secret: string };

function getWooConfig(): WooConfig | null {
  const key = (process.env.WOOCOMMERCE_CONSUMER_KEY ?? '').trim();
  const secret = (process.env.WOOCOMMERCE_CONSUMER_SECRET ?? '').trim();
  if (!key || !secret) return null;
  let siteUrl = (process.env.WOOCOMMERCE_URL ?? SITE_URL).trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(siteUrl)) siteUrl = `https://${siteUrl}`;
  return { siteUrl, key, secret };
}

type WooProductRow = {
  id: number;
  name?: string;
  status?: string;
  permalink?: string;
  sku?: string;
};

async function wooFetch(
  config: WooConfig,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  query?: Record<string, string>,
  body?: Record<string, unknown>,
): Promise<{ data: unknown; status: number; notFound?: boolean }> {
  const url = new URL(`${config.siteUrl}/wp-json/wc/v3/${path.replace(/^\/+/, '')}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  }
  const auth = Buffer.from(`${config.key}:${config.secret}`).toString('base64');
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(25000),
      cache: 'no-store',
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    throw new RavaluxeIntegrationError(
      timedOut
        ? 'WooCommerce ne jawab dene mein waqt laga diya. Baad mein try karein.'
        : 'WooCommerce se rabta nahi ho raha. Internet aur site URL check karein.',
    );
  }

  const rawText = await response.text();
  let parsed: unknown = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = null;
  }

  if (response.status === 404 && method === 'GET') {
    return { data: null, status: 404, notFound: true };
  }
  if (!response.ok) {
    if (response.status === 401) {
      throw new RavaluxeIntegrationError('WooCommerce keys galat hain ya read/write permission nahi hai.');
    }
    if (response.status === 403) {
      throw new RavaluxeIntegrationError('WooCommerce API access block hai ya write permission nahi hai. Read/Write keys check karein.');
    }
    if (response.status === 404) {
      throw new RavaluxeIntegrationError('WooCommerce REST API ya product nahi mila. Site URL check karein.');
    }
    const message = parsed && typeof parsed === 'object' && typeof (parsed as { message?: unknown }).message === 'string'
      ? (parsed as { message: string }).message.replace(/<[^>]*>/g, '').trim()
      : '';
    throw new RavaluxeIntegrationError(
      `WooCommerce request nahi ho saki (HTTP ${response.status})${message ? `: ${message.slice(0, 200)}` : ''}.`,
    );
  }
  return { data: parsed, status: response.status };
}

export async function getWooStatus(): Promise<{
  configured: boolean;
  connected: boolean;
  siteUrl: string | null;
  message: string;
}> {
  const config = getWooConfig();
  if (!config) {
    return {
      configured: false,
      connected: false,
      siteUrl: null,
      message: 'WooCommerce official API connected nahi hai. Read/Write Consumer Key aur Secret server env mein add karein; tab tak manual workflow use karein.',
    };
  }
  try {
    const result = await wooFetch(config, 'GET', 'products', { per_page: '1', _fields: 'id' });
    if (result.notFound) {
      return {
        configured: true,
        connected: false,
        siteUrl: config.siteUrl,
        message: 'WooCommerce REST API nahi mila. Site URL aur WooCommerce plugin check karein.',
      };
    }
    return {
      configured: true,
      connected: true,
      siteUrl: config.siteUrl,
      message: 'Official WooCommerce API connected hai. Draft/publish karte waqt write permission check hogi.',
    };
  } catch (error) {
    return {
      configured: true,
      connected: false,
      siteUrl: config.siteUrl,
      message: error instanceof Error ? error.message : 'WooCommerce connection check nahi ho saka.',
    };
  }
}

async function getLatestApprovedDraft(productId: string, channel: DraftChannel): Promise<ContentDraft | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('ravaluxe_content_drafts')
    .select('*')
    .eq('product_id', productId)
    .eq('channel', channel)
    .eq('approved', true)
    .order('version', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) fail(error);
  return (data as ContentDraft | null) ?? null;
}

async function getApprovedMediaUrls(productId: string): Promise<string[]> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('ravaluxe_media')
    .select('*')
    .eq('product_id', productId)
    .eq('is_approved', true)
    .order('created_at', { ascending: true });
  if (error) fail(error);
  const rows = (data ?? []) as MediaItem[];
  const urls: string[] = [];
  const paths: string[] = [];
  for (const row of rows) {
    if (row.external_url && /^https?:\/\//i.test(row.external_url)) urls.push(row.external_url);
    if (row.storage_path) paths.push(row.storage_path);
  }
  if (paths.length > 0) {
    const { data: signed } = await admin.storage.from(RAVALUXE_BUCKET).createSignedUrls(paths, 60 * 60);
    for (const row of signed ?? []) {
      if (row.signedUrl) urls.push(row.signedUrl);
    }
  }
  return Array.from(new Set(urls)).slice(0, 12);
}

export async function syncWooListing(payload: Record<string, unknown>): Promise<{ message: string; listingId: string }> {
  if (payload.confirm !== true) {
    throw new RavaluxeIntegrationError('Pehle confirmation zaroori hai.');
  }
  const config = getWooConfig();
  if (!config) {
    throw new RavaluxeIntegrationError('WooCommerce connected nahi hai. Pehle official API keys add karein ya manual workflow use karein.');
  }
  const listingId = typeof payload.listing_id === 'string' ? payload.listing_id : '';
  if (!listingId) throw new RavaluxeIntegrationError('Listing nahi mili.');
  const admin = getSupabaseAdmin();
  const { data: listingData, error: listingError } = await admin
    .from('ravaluxe_channel_listings')
    .select('*')
    .eq('id', listingId)
    .maybeSingle();
  if (listingError) fail(listingError);
  if (!listingData) throw new RavaluxeIntegrationError('Listing nahi mili.');
  const listing = listingData as ChannelListing;
  if (listing.channel !== 'woocommerce') {
    throw new RavaluxeIntegrationError('Sirf WooCommerce listing official API se sync hoti hai.');
  }
  if (listing.status !== 'approved' && listing.status !== 'published') {
    throw new RavaluxeIntegrationError('Pehle listing ko review karke Approved mark karein, phir WooCommerce par bhejein.');
  }
  const price = listing.price ?? 0;
  if (!(price > 0)) throw new RavaluxeIntegrationError('Listing price 0 hai. Pehle selling price set karein.');

  const { data: productData, error: productError } = await admin
    .from('ravaluxe_products')
    .select('*')
    .eq('id', listing.product_id)
    .maybeSingle();
  if (productError) fail(productError);
  if (!productData) throw new RavaluxeIntegrationError('Listing ka product nahi mila.');
  const product = productData as Product;

  const draft = await getLatestApprovedDraft(product.id, 'woocommerce');
  const name = (listing.title || draft?.title || product.title).trim().slice(0, 240);
  const description = (listing.description || draft?.description || product.description || '').trim().slice(0, 20000);
  const shortDescription = (product.confirmed_details ?? '').trim().slice(0, 2000);
  const images = await getApprovedMediaUrls(product.id);

  const existingSku = await wooFetch(config, 'GET', 'products', {
    sku: product.sku,
    per_page: '1',
    _fields: 'id,name,status,permalink',
  });
  const existingMatch = Array.isArray(existingSku.data) && existingSku.data.length > 0
    ? (existingSku.data[0] as WooProductRow)
    : null;

  let targetId: number | null = listing.woo_product_id ?? null;
  let linkedExistingMatch = false;
  if (targetId === null && existingMatch) {
    if (payload.confirm_existing_match !== true) {
      throw new RavaluxeIntegrationError(
        `WooCommerce mein SKU "${product.sku}" pehle se product ID ${existingMatch.id} ke sath maujood hai. Duplicate banane se bachne ke liye "SKU already exists to usi product ko update karein" option tick karke dobara try karein.`,
      );
    }
    targetId = existingMatch.id;
    linkedExistingMatch = true;
  } else if (targetId !== null && existingMatch && existingMatch.id !== targetId) {
    throw new RavaluxeIntegrationError(
      `WooCommerce mein ye SKU pehle se doosre product ID ${existingMatch.id} par hai. Pehle WooCommerce mein duplicate SKU theek karein.`,
    );
  }

  const existingStatus = linkedExistingMatch ? existingMatch?.status ?? null : listing.woo_status;
  if (targetId !== null && (existingStatus === 'publish' || listing.woo_status === 'publish')) {
    if (payload.confirm_live_update !== true) {
      throw new RavaluxeIntegrationError(
        'Ye WooCommerce product live publish hai. Live product update karne ke liye "Live product update" confirmation tick karein.',
      );
    }
  }

  const productPayload: Record<string, unknown> = {
    name,
    type: 'simple',
    sku: product.sku,
    regular_price: String(price),
    description,
    short_description: shortDescription,
  };
  if (images.length > 0) productPayload.images = images.map((src) => ({ src }));

  let response: unknown;
  if (targetId === null) {
    productPayload.status = 'draft';
    const created = await wooFetch(config, 'POST', 'products', undefined, productPayload);
    response = created.data;
  } else {
    const isLive = existingStatus === 'publish' || listing.woo_status === 'publish';
    if (!isLive) productPayload.status = 'draft';
    const updated = await wooFetch(config, 'PUT', `products/${targetId}`, undefined, productPayload);
    response = updated.data;
  }

  const wooProduct = (response && typeof response === 'object' ? response : {}) as WooProductRow;
  if (typeof wooProduct.id !== 'number') {
    throw new RavaluxeIntegrationError('WooCommerce se product ID nahi mili. Sync confirm nahi hua.');
  }
  const wooStatus = wooProduct.status ?? (existingStatus === 'publish' ? 'publish' : 'draft');
  const listingUpdate: Record<string, unknown> = {
    woo_product_id: wooProduct.id,
    woo_status: wooStatus,
    last_synced_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...(wooProduct.permalink ? { listing_url: wooProduct.permalink } : {}),
  };
  if (wooStatus === 'publish' && listing.status !== 'published') {
    listingUpdate.status = 'published';
    listingUpdate.published_at = listing.published_at ?? new Date().toISOString();
  }
  const { error: updateError } = await admin
    .from('ravaluxe_channel_listings')
    .update(listingUpdate)
    .eq('id', listing.id);
  if (updateError) fail(updateError);

  const message =
    targetId === null
      ? `WooCommerce par draft product ban gaya (ID ${wooProduct.id}). Review ke baad alag button se publish karein.`
      : wooStatus === 'publish'
        ? `WooCommerce ka live product (ID ${wooProduct.id}) approve kiye gaye changes ke sath update ho gaya.`
        : `WooCommerce draft product (ID ${wooProduct.id}) update ho gaya. Abhi publish nahi hua.`;
  await logActivity('woo_sync', 'listing', listing.id, message);
  return { message, listingId: listing.id };
}

export async function publishWooListing(payload: Record<string, unknown>): Promise<{ message: string; listingId: string }> {
  if (payload.confirm !== true) throw new RavaluxeIntegrationError('Publish karne se pehle confirmation zaroori hai.');
  const config = getWooConfig();
  if (!config) throw new RavaluxeIntegrationError('WooCommerce connected nahi hai.');
  const listingId = typeof payload.listing_id === 'string' ? payload.listing_id : '';
  if (!listingId) throw new RavaluxeIntegrationError('Listing nahi mili.');
  const admin = getSupabaseAdmin();
  const { data: listingData, error } = await admin
    .from('ravaluxe_channel_listings')
    .select('*')
    .eq('id', listingId)
    .maybeSingle();
  if (error) fail(error);
  if (!listingData) throw new RavaluxeIntegrationError('Listing nahi mili.');
  const listing = listingData as ChannelListing;
  if (listing.channel !== 'woocommerce' || !listing.woo_product_id) {
    throw new RavaluxeIntegrationError('Pehle product ko WooCommerce draft ke tor par bhejein.');
  }
  if (listing.status !== 'approved') {
    throw new RavaluxeIntegrationError('Live publish se pehle listing ka status Approved hona chahiye.');
  }
  if (listing.woo_status === 'publish') {
    throw new RavaluxeIntegrationError('Ye product WooCommerce par pehle se publish hai.');
  }
  const result = await wooFetch(config, 'PUT', `products/${listing.woo_product_id}`, undefined, { status: 'publish' });
  const wooProduct = (result.data && typeof result.data === 'object' ? result.data : {}) as WooProductRow;
  const now = new Date().toISOString();
  const { error: updateError } = await admin
    .from('ravaluxe_channel_listings')
    .update({
      status: 'published',
      woo_status: 'publish',
      published_at: now,
      last_synced_at: now,
      updated_at: now,
      ...(wooProduct.permalink ? { listing_url: wooProduct.permalink } : {}),
    })
    .eq('id', listing.id);
  if (updateError) fail(updateError);
  const message = `WooCommerce product ID ${listing.woo_product_id} live publish ho gaya.`;
  await logActivity('woo_publish', 'listing', listing.id, message);
  return { message, listingId: listing.id };
}

export async function getIntegrationStatus(): Promise<Record<string, unknown>> {
  const admin = getSupabaseAdmin();
  let storageConnected = false;
  let storageMessage = 'Storage bucket check nahi ho saka.';
  try {
    const { error } = await admin.storage.from(RAVALUXE_BUCKET).list('', { limit: 1 });
    if (error) {
      storageMessage =
        'Storage bucket nahi mila. Migration chalayein ya Supabase Storage check karein. Media upload tab tak kaam nahi karega.';
    } else {
      storageConnected = true;
      storageMessage = 'Private Supabase Storage bucket connected hai (photos/videos).';
    }
  } catch {
    storageMessage = 'Supabase Storage se rabta nahi ho raha.';
  }
  const woo = await getWooStatus();
  const aiConfigured = isAiConfigured();
  return {
    ai: {
      configured: aiConfigured,
      connected: aiConfigured,
      mode: 'server',
      message: aiConfigured
        ? 'AI key server par maujood hai. AI content draft generate ho sakta hai; final approve aap karenge.'
        : 'AI key set nahi hai. Manual content editor use karein.',
    },
    storage: {
      configured: storageConnected,
      connected: storageConnected,
      message: storageMessage,
    },
    woocommerce: {
      configured: woo.configured,
      connected: woo.connected,
      site_url: woo.siteUrl,
      message: woo.message,
      mode: 'official-rest-api',
    },
    postex: {
      configured: false,
      connected: false,
      mode: 'manual',
      message: 'Official PostEx API access confirm nahi hui. Filhaal manual booking workflow use karein; koi auto booking nahi hoti.',
    },
    publer: {
      configured: false,
      connected: false,
      mode: 'manual',
      message: 'Publer official API connected nahi hai. Content copy/export karke manually post karein.',
    },
    social: {
      configured: false,
      connected: false,
      mode: 'manual',
      message: 'Instagram, Facebook, TikTok, Daraz aur OLX posting manual hai. Koi unofficial automation nahi.',
    },
    ads: {
      configured: false,
      connected: false,
      mode: 'manual',
      message: 'Meta Ads API connected nahi hai. Campaign spend aur orders manually record karein.',
    },
    imageAi: {
      configured: false,
      connected: false,
      mode: 'manual',
      message: 'AI image generation connected nahi hai. Original/edited photos upload karein aur approve karein.',
    },
  };
}
