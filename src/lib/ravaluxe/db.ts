import { getSupabaseAdmin } from '@/lib/supabase';
import type {
  ActivityEntry,
  AdAllocation,
  Campaign,
  ChannelListing,
  ContentDraft,
  Customer,
  MediaItem,
  Order,
  OrderItem,
  OrderStatusHistory,
  Product,
  PurchaseItem,
  PurchaseTrip,
  RavaluxeBootstrap,
  RavaluxeReminder,
  RavaluxeSettings,
  SourcingEntry,
  Supplier,
} from './types';

export const RAVALUXE_SETUP_FILE = 'supabase/migrations/20261230_ravaluxe_watch_business.sql';
export const RAVALUXE_BUCKET = 'ravaluxe-media';
export const RAVALUXE_SETUP_ERROR = `Ravaluxe ki Supabase tables abhi nahi bani hain. ${RAVALUXE_SETUP_FILE} ko Supabase Dashboard > SQL Editor mein chalayein, phir page refresh karein.`;
export const RAVALUXE_DB_ERROR =
  'Ravaluxe database se baat nahi ho rahi. Internet aur Supabase settings check karein.';
export const RAVALUXE_MEDIA_ERROR =
  'Ravaluxe media upload nahi ho saka. Supabase Storage bucket check karein aur migration dobara chalayein.';

export class RavaluxeSetupError extends Error {
  constructor(message = RAVALUXE_SETUP_ERROR) {
    super(message);
    this.name = 'RavaluxeSetupError';
  }
}

export class RavaluxeValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RavaluxeValidationError';
  }
}

export class RavaluxeIntegrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RavaluxeIntegrationError';
  }
}

type SupabaseErrorLike = {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
};

export function isRavaluxeSetupError(error: unknown): boolean {
  if (error instanceof RavaluxeSetupError) return true;
  if (!error || typeof error !== 'object') return false;
  const candidate = error as SupabaseErrorLike;
  const code = candidate.code ?? '';
  const message = `${candidate.message ?? ''} ${candidate.details ?? ''}`.toLowerCase();
  return (
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    code === '42P01' ||
    message.includes('could not find the table') ||
    message.includes('schema cache') ||
    message.includes('relation "public.ravaluxe_') ||
    (message.includes('bucket') && message.includes('not found'))
  );
}

export function fail(error: unknown): never {
  if (isRavaluxeSetupError(error)) throw new RavaluxeSetupError();
  if (error instanceof RavaluxeValidationError) throw error;
  const message =
    error && typeof error === 'object' && typeof (error as SupabaseErrorLike).message === 'string'
      ? (error as SupabaseErrorLike).message
      : 'Ravaluxe database request failed';
  const wrapped = new Error(message);
  wrapped.name = 'RavaluxeDatabaseError';
  throw wrapped;
}

export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as SupabaseErrorLike;
  return candidate.code === '23505' || /duplicate key/i.test(candidate.message ?? '');
}

export function ravaluxeFriendlyError(error: unknown): string {
  if (error instanceof RavaluxeSetupError) return error.message;
  if (error instanceof RavaluxeValidationError) return error.message;
  if (isRavaluxeSetupError(error)) return RAVALUXE_SETUP_ERROR;
  return RAVALUXE_DB_ERROR;
}

export function isAiConfigured(): boolean {
  return Boolean(
    (process.env.AI_API_KEY ?? '').trim() ||
      (process.env.GEMINI_API_KEY ?? '').trim() ||
      (process.env.GOOGLE_AI_STUDIO_API_KEY ?? '').trim() ||
      (process.env.GROQ_API_KEY ?? '').trim(),
  );
}

export function isWooConfigured(): boolean {
  return Boolean(
    (process.env.WOOCOMMERCE_CONSUMER_KEY ?? '').trim() &&
      (process.env.WOOCOMMERCE_CONSUMER_SECRET ?? '').trim(),
  );
}

export function isImageAiConfigured(): boolean {
  const provider = (process.env.IMAGE_AI_PROVIDER ?? '').trim().toLowerCase();
  const fal = Boolean((process.env.FAL_KEY ?? '').trim());
  const openAi = Boolean((process.env.OPENAI_API_KEY ?? '').trim());
  if (provider === 'openai') return openAi;
  if (provider === 'fal') return fal;
  return fal || openAi;
}

export function isPostExConfigured(): boolean {
  return Boolean((process.env.POSTEX_API_TOKEN ?? '').trim());
}

export async function logActivity(
  action: string,
  entityType: string,
  entityId: string | null,
  summary: string,
): Promise<void> {
  try {
    await getSupabaseAdmin().from('ravaluxe_activity_log').insert({
      action,
      entity_type: entityType,
      entity_id: entityId,
      summary: summary.slice(0, 500),
    });
  } catch (error) {
    console.error('Ravaluxe activity log failed:', error instanceof Error ? error.message : 'unknown');
  }
}

export async function getSettingsRow(): Promise<RavaluxeSettings> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.from('ravaluxe_settings').select('*').eq('id', 1).maybeSingle();
  if (error) fail(error);
  if (data) return data as RavaluxeSettings;

  const { data: created, error: insertError } = await admin
    .from('ravaluxe_settings')
    .insert({ id: 1 })
    .select('*')
    .single();
  if (insertError) fail(insertError);
  return created as RavaluxeSettings;
}

async function addSignedMediaUrls(items: MediaItem[]): Promise<{ items: MediaItem[]; storageError: boolean }> {
  const admin = getSupabaseAdmin();
  const paths = Array.from(
    new Set(
      items
        .map((item) => item.storage_path)
        .filter((path): path is string => typeof path === 'string' && path.length > 0),
    ),
  );
  if (paths.length === 0) return { items, storageError: false };

  try {
    const { data, error } = await admin.storage.from(RAVALUXE_BUCKET).createSignedUrls(paths, 60 * 60 * 6);
    if (error) {
      console.error('Ravaluxe media signed URL failed:', error.message);
      return { items: items.map((item) => ({ ...item, signed_url: null })), storageError: true };
    }
    const map = new Map<string, string>();
    for (const row of data ?? []) {
      if (row.path && row.signedUrl) map.set(row.path, row.signedUrl);
    }
    return {
      items: items.map((item) => ({
        ...item,
        signed_url: item.storage_path ? map.get(item.storage_path) ?? null : null,
      })),
      storageError: false,
    };
  } catch (error) {
    console.error(
      'Ravaluxe media signed URL exception:',
      error instanceof Error ? error.message : 'unknown',
    );
    return { items: items.map((item) => ({ ...item, signed_url: null })), storageError: true };
  }
}

export async function getRavaluxeBootstrap(): Promise<RavaluxeBootstrap & { storageError?: boolean }> {
  const admin = getSupabaseAdmin();

  const settings = await getSettingsRow();

  const [
    suppliersRes,
    sourcingRes,
    productsRes,
    tripsRes,
    purchaseItemsRes,
    customersRes,
    ordersRes,
    orderItemsRes,
    historyRes,
    listingsRes,
    draftsRes,
    mediaRes,
    campaignsRes,
    allocationsRes,
    remindersRes,
    activityRes,
  ] = await Promise.all([
    admin.from('ravaluxe_suppliers').select('*').order('name', { ascending: true }).limit(2000),
    admin.from('ravaluxe_sourcing_entries').select('*').order('created_at', { ascending: false }).limit(2000),
    admin.from('ravaluxe_products').select('*').order('updated_at', { ascending: false }).limit(3000),
    admin.from('ravaluxe_purchase_trips').select('*').order('trip_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000),
    admin.from('ravaluxe_purchase_items').select('*').order('created_at', { ascending: true }).limit(5000),
    admin.from('ravaluxe_customers').select('*').order('updated_at', { ascending: false }).limit(5000),
    admin.from('ravaluxe_orders').select('*').order('created_at', { ascending: false }).limit(5000),
    admin.from('ravaluxe_order_items').select('*').order('created_at', { ascending: true }).limit(10000),
    admin.from('ravaluxe_order_status_history').select('*').order('created_at', { ascending: false }).limit(10000),
    admin.from('ravaluxe_channel_listings').select('*').order('updated_at', { ascending: false }).limit(5000),
    admin.from('ravaluxe_content_drafts').select('*').order('version', { ascending: false }).order('created_at', { ascending: false }).limit(5000),
    admin.from('ravaluxe_media').select('*').order('created_at', { ascending: true }).limit(5000),
    admin.from('ravaluxe_campaigns').select('*').order('created_at', { ascending: false }).limit(1000),
    admin.from('ravaluxe_ad_allocations').select('*').order('created_at', { ascending: true }).limit(5000),
    admin.from('ravaluxe_reminders').select('*').order('due_at', { ascending: true }).limit(2000),
    admin.from('ravaluxe_activity_log').select('*').order('created_at', { ascending: false }).limit(300),
  ]);

  for (const result of [
    suppliersRes,
    sourcingRes,
    productsRes,
    tripsRes,
    purchaseItemsRes,
    customersRes,
    ordersRes,
    orderItemsRes,
    historyRes,
    listingsRes,
    draftsRes,
    mediaRes,
    campaignsRes,
    allocationsRes,
    remindersRes,
    activityRes,
  ]) {
    if (result.error) fail(result.error);
  }

  const media = await addSignedMediaUrls((mediaRes.data ?? []) as MediaItem[]);

  return {
    settings,
    suppliers: (suppliersRes.data ?? []) as Supplier[],
    sourcing: (sourcingRes.data ?? []) as SourcingEntry[],
    products: (productsRes.data ?? []) as Product[],
    trips: (tripsRes.data ?? []) as PurchaseTrip[],
    purchaseItems: (purchaseItemsRes.data ?? []) as PurchaseItem[],
    customers: (customersRes.data ?? []) as Customer[],
    orders: (ordersRes.data ?? []) as Order[],
    orderItems: (orderItemsRes.data ?? []) as OrderItem[],
    orderHistory: (historyRes.data ?? []) as OrderStatusHistory[],
    listings: (listingsRes.data ?? []) as ChannelListing[],
    drafts: (draftsRes.data ?? []) as ContentDraft[],
    media: media.items,
    campaigns: (campaignsRes.data ?? []) as Campaign[],
    allocations: (allocationsRes.data ?? []) as AdAllocation[],
    reminders: (remindersRes.data ?? []) as RavaluxeReminder[],
    activity: (activityRes.data ?? []) as ActivityEntry[],
    integrations: {
      aiConfigured: isAiConfigured(),
      woocommerceConfigured: isWooConfigured(),
      imageAiConfigured: isImageAiConfigured(),
      postexConfigured: isPostExConfigured(),
    },
    generatedAt: new Date().toISOString(),
    storageError: media.storageError,
  };
}

export async function removeStoragePaths(paths: string[]): Promise<void> {
  const clean = Array.from(new Set(paths.filter((path) => typeof path === 'string' && path.length > 0)));
  if (clean.length === 0) return;
  try {
    const { error } = await getSupabaseAdmin().storage.from(RAVALUXE_BUCKET).remove(clean);
    if (error) {
      console.error('Ravaluxe storage remove failed:', error.message);
    }
  } catch (error) {
    console.error('Ravaluxe storage remove failed:', error instanceof Error ? error.message : 'unknown');
  }
}
