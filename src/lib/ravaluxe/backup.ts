import { getSupabaseAdmin } from '@/lib/supabase';
import {
  RavaluxeValidationError,
  fail,
  getRavaluxeBootstrap,
  logActivity,
} from './db';

type BackupTables = {
  suppliers: Record<string, unknown>[];
  sourcing: Record<string, unknown>[];
  products: Record<string, unknown>[];
  trips: Record<string, unknown>[];
  purchaseItems: Record<string, unknown>[];
  customers: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  orderItems: Record<string, unknown>[];
  orderHistory: Record<string, unknown>[];
  listings: Record<string, unknown>[];
  drafts: Record<string, unknown>[];
  media: Record<string, unknown>[];
  campaigns: Record<string, unknown>[];
  allocations: Record<string, unknown>[];
  reminders: Record<string, unknown>[];
  activity: Record<string, unknown>[];
};

export type RavaluxeBackup = {
  app: 'ravaluxe';
  version: 1;
  exported_at: string;
  settings: Record<string, unknown>;
  tables: BackupTables;
};

const BACKUP_TABLE_KEYS: (keyof BackupTables)[] = [
  'suppliers',
  'sourcing',
  'products',
  'trips',
  'purchaseItems',
  'customers',
  'orders',
  'orderItems',
  'orderHistory',
  'listings',
  'drafts',
  'media',
  'campaigns',
  'allocations',
  'reminders',
  'activity',
];

export async function buildRavaluxeBackup(): Promise<RavaluxeBackup> {
  const data = await getRavaluxeBootstrap();
  const stripMedia = data.media.map((item) => {
    const copy: Record<string, unknown> = { ...item };
    delete copy.signed_url;
    return copy;
  });

  return {
    app: 'ravaluxe',
    version: 1,
    exported_at: new Date().toISOString(),
    settings: { ...data.settings } as unknown as Record<string, unknown>,
    tables: {
      suppliers: data.suppliers as unknown as Record<string, unknown>[],
      sourcing: data.sourcing as unknown as Record<string, unknown>[],
      products: data.products as unknown as Record<string, unknown>[],
      trips: data.trips as unknown as Record<string, unknown>[],
      purchaseItems: data.purchaseItems as unknown as Record<string, unknown>[],
      customers: data.customers as unknown as Record<string, unknown>[],
      orders: data.orders as unknown as Record<string, unknown>[],
      orderItems: data.orderItems as unknown as Record<string, unknown>[],
      orderHistory: data.orderHistory as unknown as Record<string, unknown>[],
      listings: data.listings as unknown as Record<string, unknown>[],
      drafts: data.drafts as unknown as Record<string, unknown>[],
      media: stripMedia,
      campaigns: data.campaigns as unknown as Record<string, unknown>[],
      allocations: data.allocations as unknown as Record<string, unknown>[],
      reminders: data.reminders as unknown as Record<string, unknown>[],
      activity: data.activity as unknown as Record<string, unknown>[],
    },
  };
}

const TABLE_SPECS: Array<{
  key: keyof BackupTables;
  table: string;
  columns: string[];
}> = [
  {
    key: 'suppliers',
    table: 'ravaluxe_suppliers',
    columns: ['id', 'name', 'contact_name', 'phone', 'whatsapp_group', 'source', 'notes', 'created_at', 'updated_at'],
  },
  {
    key: 'sourcing',
    table: 'ravaluxe_sourcing_entries',
    columns: ['id', 'supplier_id', 'supplier_name', 'raw_text', 'source_date', 'quoted_price', 'availability_status', 'notes', 'created_at', 'updated_at'],
  },
  {
    key: 'products',
    table: 'ravaluxe_products',
    columns: [
      'id', 'sku', 'brand', 'model', 'title', 'supplier_id', 'supplier_name', 'sourcing_id', 'source_method',
      'status', 'description', 'confirmed_details', 'unconfirmed_details', 'supplier_quoted_price',
      'purchase_price', 'qty_purchased', 'qty_available', 'qty_reserved', 'qty_sold', 'qty_returned',
      'qty_damaged', 'qty_unavailable', 'low_stock_threshold', 'public_notes', 'internal_notes',
      'created_at', 'updated_at',
    ],
  },
  {
    key: 'trips',
    table: 'ravaluxe_purchase_trips',
    columns: ['id', 'title', 'trip_date', 'supplier_id', 'supplier_name', 'total_petrol', 'extra_cost', 'extra_cost_note', 'notes', 'created_at', 'updated_at'],
  },
  {
    key: 'purchaseItems',
    table: 'ravaluxe_purchase_items',
    columns: ['id', 'trip_id', 'product_id', 'product_name', 'sku', 'qty', 'actual_unit_price', 'quoted_unit_price', 'stock_added', 'notes', 'created_at'],
  },
  {
    key: 'customers',
    table: 'ravaluxe_customers',
    columns: ['id', 'name', 'phone', 'phone_display', 'city', 'address', 'notes', 'created_at', 'updated_at'],
  },
  {
    key: 'orders',
    table: 'ravaluxe_orders',
    columns: [
      'id', 'order_no', 'customer_id', 'customer_name', 'customer_phone', 'customer_phone_display',
      'customer_city', 'customer_address', 'source_channel', 'status', 'supplier_status', 'purchase_status',
      'order_date', 'expected_delivery_date', 'notes', 'customer_notes', 'items_subtotal', 'discount',
      'delivery_charged', 'total', 'advance_status', 'advance_requested_amount', 'advance_amount',
      'advance_requested_at', 'advance_received_at', 'cod_amount', 'courier_name', 'tracking_number',
      'booking_date', 'pickup_status', 'pickup_date', 'delivery_attempts', 'delivered_at',
      'actual_courier_cost', 'platform_fee', 'payment_fee', 'return_reattempt_cost', 'other_cost',
      'other_cost_note', 'packaging_snapshot', 'packaging_total', 'created_at', 'updated_at',
    ],
  },
  {
    key: 'orderItems',
    table: 'ravaluxe_order_items',
    columns: ['id', 'order_id', 'product_id', 'sku', 'title', 'qty', 'unit_price', 'unit_cost', 'purchase_status', 'stock_state', 'created_at'],
  },
  {
    key: 'orderHistory',
    table: 'ravaluxe_order_status_history',
    columns: ['id', 'order_id', 'status', 'note', 'created_at'],
  },
  {
    key: 'listings',
    table: 'ravaluxe_channel_listings',
    columns: ['id', 'product_id', 'channel', 'status', 'title', 'description', 'caption', 'price', 'media_notes', 'listing_url', 'notes', 'woo_product_id', 'woo_status', 'last_synced_at', 'published_at', 'created_at', 'updated_at'],
  },
  {
    key: 'drafts',
    table: 'ravaluxe_content_drafts',
    columns: ['id', 'product_id', 'channel', 'title', 'description', 'seo_title', 'meta_description', 'slug', 'keywords', 'alt_text', 'caption', 'video_script', 'ad_copy', 'hashtags', 'missing_info', 'source', 'approved', 'version', 'created_at', 'updated_at'],
  },
  {
    key: 'media',
    table: 'ravaluxe_media',
    columns: ['id', 'product_id', 'sourcing_id', 'order_id', 'usage', 'variant', 'is_approved', 'storage_path', 'external_url', 'file_name', 'mime_type', 'size_bytes', 'notes', 'created_at'],
  },
  {
    key: 'campaigns',
    table: 'ravaluxe_campaigns',
    columns: ['id', 'name', 'platform', 'product_id', 'creative_notes', 'start_date', 'end_date', 'budget', 'actual_spend', 'inquiries', 'notes', 'created_at', 'updated_at'],
  },
  {
    key: 'allocations',
    table: 'ravaluxe_ad_allocations',
    columns: ['id', 'campaign_id', 'order_id', 'amount', 'notes', 'created_at'],
  },
  {
    key: 'reminders',
    table: 'ravaluxe_reminders',
    columns: ['id', 'title', 'category', 'due_at', 'notes', 'status', 'related_order_id', 'related_product_id', 'completed_at', 'created_at'],
  },
  {
    key: 'activity',
    table: 'ravaluxe_activity_log',
    columns: ['id', 'action', 'entity_type', 'entity_id', 'summary', 'created_at'],
  },
];

const DELETE_ORDER = [
  'ravaluxe_order_status_history',
  'ravaluxe_ad_allocations',
  'ravaluxe_order_items',
  'ravaluxe_media',
  'ravaluxe_content_drafts',
  'ravaluxe_channel_listings',
  'ravaluxe_reminders',
  'ravaluxe_orders',
  'ravaluxe_campaigns',
  'ravaluxe_customers',
  'ravaluxe_purchase_items',
  'ravaluxe_purchase_trips',
  'ravaluxe_products',
  'ravaluxe_sourcing_entries',
  'ravaluxe_suppliers',
  'ravaluxe_settings',
  'ravaluxe_activity_log',
];

function pickColumns(row: Record<string, unknown>, columns: string[]): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const column of columns) {
    if (Object.prototype.hasOwnProperty.call(row, column)) {
      picked[column] = row[column];
    }
  }
  return picked;
}

function validation(message: string): never {
  throw new RavaluxeValidationError(message);
}

function cleanRows(input: unknown, label: string): Record<string, unknown>[] {
  if (!Array.isArray(input)) validation(`${label} backup mein sahi nahi hai.`);
  if (input.length > 20000) validation(`${label} backup mein bohat zyada rows hain.`);
  return input.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      validation(`${label} backup ki row sahi nahi hai.`);
    }
    return row as Record<string, unknown>;
  });
}

async function insertChunks(table: string, rows: Record<string, unknown>[]): Promise<void> {
  const admin = getSupabaseAdmin();
  for (let index = 0; index < rows.length; index += 150) {
    const chunk = rows.slice(index, index + 150);
    if (chunk.length === 0) continue;
    const { error } = await admin.from(table).insert(chunk);
    if (error) fail(error);
  }
}

export async function restoreRavaluxeBackup(payload: Record<string, unknown>): Promise<{
  counts: Record<string, number>;
}> {
  if (payload.confirm !== 'RESTORE') {
    validation('Restore ke liye pehle confirmation likhna zaroori hai.');
  }
  const backup = payload.backup as Record<string, unknown> | undefined;
  if (!backup || typeof backup !== 'object' || Array.isArray(backup)) {
    validation('Backup file ka data sahi nahi hai.');
  }
  if (backup.app !== 'ravaluxe') {
    validation('Ye Ravaluxe ki backup file nahi hai.');
  }
  const tables = backup.tables as Record<string, unknown> | undefined;
  if (!tables || typeof tables !== 'object' || Array.isArray(tables)) {
    validation('Backup mein tables ka data missing hai.');
  }
  const rawSettings = backup.settings;
  if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)) {
    validation('Backup mein settings missing hain.');
  }

  const cleaned = new Map<keyof BackupTables, Record<string, unknown>[]>();
  for (const spec of TABLE_SPECS) {
    const rows = cleanRows((tables as Record<string, unknown>)[spec.key] ?? [], spec.key);
    cleaned.set(
      spec.key,
      rows.map((row) => pickColumns(row, spec.columns)),
    );
  }
  const settings = pickColumns(
    rawSettings as Record<string, unknown>,
    [
      'id', 'markup_percent', 'default_courier', 'packing_box', 'packing_sticker', 'packing_bag',
      'packing_bubble', 'packing_flyer', 'packing_print', 'packing_tape', 'updated_at',
    ],
  );
  settings.id = 1;

  for (const spec of TABLE_SPECS) {
    if (spec.key === 'activity') continue;
    const orders = cleaned.get('orders') ?? [];
    const products = cleaned.get('products') ?? [];
    if (spec.key === 'orders') {
      for (const order of orders) {
        if (!order.order_no || !order.customer_name || !order.customer_phone) {
          validation('Backup mein kisi order ka order number ya customer missing hai.');
        }
      }
    }
    if (spec.key === 'products') {
      for (const product of products) {
        if (!product.sku || !product.title) {
          validation('Backup mein kisi product ka SKU ya title missing hai.');
        }
      }
    }
  }

  const admin = getSupabaseAdmin();
  for (const table of DELETE_ORDER) {
    const { error } = await admin.from(table).delete().not('id', 'is', null);
    if (error) fail(error);
  }

  for (const spec of TABLE_SPECS) {
    const rows = cleaned.get(spec.key) ?? [];
    await insertChunks(spec.table, rows);
  }
  const { error: settingsError } = await admin.from('ravaluxe_settings').insert(settings);
  if (settingsError) fail(settingsError);

  await logActivity('restore_backup', 'backup', null, 'Ravaluxe backup restore kiya gaya.');
  const counts: Record<string, number> = {};
  for (const spec of TABLE_SPECS) counts[spec.key] = (cleaned.get(spec.key) ?? []).length;
  counts.settings = 1;
  return { counts };
}

export function summarizeBackup(raw: unknown): { ok: true; summary: Record<string, number>; exportedAt: string | null } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Backup file sahi JSON nahi hai.' };
  }
  const candidate = raw as Record<string, unknown>;
  if (candidate.app !== 'ravaluxe' || !candidate.tables || typeof candidate.tables !== 'object') {
    return { ok: false, error: 'Ye Ravaluxe ki backup file nahi hai.' };
  }
  const tables = candidate.tables as Record<string, unknown>;
  const summary: Record<string, number> = {};
  for (const key of BACKUP_TABLE_KEYS) {
    const value = tables[key];
    if (!Array.isArray(value)) {
      return { ok: false, error: `Backup mein ${key} missing hai.` };
    }
    summary[key] = value.length;
  }
  return {
    ok: true,
    summary,
    exportedAt: typeof candidate.exported_at === 'string' ? candidate.exported_at : null,
  };
}
