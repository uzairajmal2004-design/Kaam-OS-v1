import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  ADVANCE_STATUSES,
  AVAILABILITY_STATUSES,
  CAMPAIGN_PLATFORMS,
  CHANNELS,
  DRAFT_CHANNELS,
  ITEM_PURCHASE_STATUSES,
  LISTING_CHANNELS,
  LISTING_STATUSES,
  MEDIA_USAGES,
  MEDIA_VARIANTS,
  ORDER_STATUSES,
  PICKUP_STATUSES,
  PRODUCT_STATUSES,
  PURCHASE_STATUSES,
  REMINDER_CATEGORIES,
  RESERVED_ORDER_STATUSES,
  SOURCE_METHODS,
  SUPPLIER_STATUSES,
  type ListingChannel,
  type OrderStatus,
} from './constants';
import {
  calculateOrderTotals,
  dateOnly,
  getProductCostInfo,
  normalizePhone,
  packingSnapshot,
  pktDateTimeInputToIso,
  roundMoney,
  suggestedPrice,
  summarizeTrip,
  todayPkt,
  toNumber,
} from './calculations';
import {
  RavaluxeValidationError,
  fail,
  getSettingsRow,
  isUniqueViolation,
  logActivity,
  removeStoragePaths,
  ravaluxeFriendlyError,
} from './db';
import {
  RavaluxeIntegrationError,
  generateContentDrafts,
  publishWooListing,
  syncWooListing,
} from './integrations';
import { restoreRavaluxeBackup } from './backup';
import { generateOrEditProductImage } from './image-ai';
import { bookPostExOrder, getPostExPickupOptions, trackPostExOrder } from './postex';
import type {
  ApiResult,
  ContentDraft,
  Customer,
  Order,
  OrderItem,
  Product,
  PurchaseItem,
  PurchaseTrip,
  RavaluxeSettings,
} from './types';

type Payload = Record<string, unknown>;
type StockState = OrderItem['stock_state'];
type PurchaseItemStatus = OrderItem['purchase_status'];
type StockCounts = Pick<
  Product,
  'qty_purchased' | 'qty_available' | 'qty_reserved' | 'qty_sold' | 'qty_returned' | 'qty_damaged' | 'qty_unavailable'
>;

function invalid(message: string): never {
  throw new RavaluxeValidationError(message);
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function requiredText(value: unknown, label: string, max: number): string {
  const clean = text(value, max);
  if (!clean) invalid(`${label} likhna zaroori hai.`);
  return clean;
}

function nullableText(value: unknown, max: number): string | null {
  const clean = text(value, max);
  return clean || null;
}

function numeric(value: unknown, label: string, options: { min?: number; max?: number; fallback?: number } = {}): number {
  const min = options.min ?? 0;
  const max = options.max ?? 1000000000;
  if (value === null || value === undefined || value === '') {
    if (options.fallback !== undefined) return options.fallback;
    invalid(`${label} likhna zaroori hai.`);
  }
  const parsed = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(parsed)) invalid(`${label} sahi number nahi hai.`);
  if (parsed < min) invalid(`${label} ${min} se kam nahi ho sakta.`);
  if (parsed > max) invalid(`${label} bohat zyada hai.`);
  return roundMoney(parsed);
}

function integer(value: unknown, label: string, options: { min?: number; max?: number; fallback?: number } = {}): number {
  const min = options.min ?? 0;
  const max = options.max ?? 1000000;
  if (value === null || value === undefined || value === '') {
    if (options.fallback !== undefined) return options.fallback;
    invalid(`${label} likhna zaroori hai.`);
  }
  const parsed = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(parsed)) invalid(`${label} poora number hona chahiye.`);
  if (parsed < min) invalid(`${label} ${min} se kam nahi ho sakta.`);
  if (parsed > max) invalid(`${label} bohat zyada hai.`);
  return parsed;
}

function nullableNumeric(value: unknown, label: string, options: { min?: number; max?: number } = {}): number | null {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  return numeric(value, label, options);
}

function enumValue<T extends string>(value: unknown, list: readonly T[], label: string, fallback?: T): T {
  if ((value === null || value === undefined || value === '') && fallback !== undefined) return fallback;
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!(list as readonly string[]).includes(clean)) invalid(`${label} sahi nahi hai.`);
  return clean as T;
}

function uuidOrNull(value: unknown, label: string): string | null {
  if (value === null || value === undefined) return null;
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!clean) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)) {
    invalid(`${label} sahi nahi hai.`);
  }
  return clean;
}

function requiredUuid(value: unknown, label: string): string {
  const parsed = uuidOrNull(value, label);
  if (!parsed) invalid(`${label} zaroori hai.`);
  return parsed;
}

function dateValue(value: unknown, label: string, fallback?: string | null): string | null {
  if (value === null || value === undefined || String(value).trim() === '') return fallback ?? null;
  const clean = dateOnly(String(value));
  if (!clean || !/^\d{4}-\d{2}-\d{2}$/.test(clean)) invalid(`${label} ki date sahi nahi hai.`);
  const date = new Date(`${clean}T00:00:00+05:00`);
  if (Number.isNaN(date.getTime())) invalid(`${label} ki date sahi nahi hai.`);
  return clean;
}

function requiredDate(value: unknown, label: string, fallback?: string): string {
  const parsed = dateValue(value, label, fallback ?? null);
  if (!parsed) invalid(`${label} ki date likhein.`);
  return parsed;
}

function boolValue(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}

function httpUrlOrNull(value: unknown, label: string): string | null {
  const clean = text(value, 1000);
  if (!clean) return null;
  if (!/^https?:\/\//i.test(clean)) invalid(`${label} https:// se shuru hona chahiye.`);
  return clean;
}

function friendlyError(error: unknown): string {
  if (error instanceof RavaluxeIntegrationError) return error.message;
  if (error instanceof RavaluxeValidationError) return error.message;
  return ravaluxeFriendlyError(error);
}

async function insertAndGet<T>(client: SupabaseClient, table: string, row: Record<string, unknown>, label: string): Promise<T> {
  const { data, error } = await client.from(table).insert(row).select('*').single();
  if (error) fail(error);
  if (!data) invalid(`${label} save nahi hua.`);
  return data as T;
}

async function getRow<T>(client: SupabaseClient, table: string, id: string, label: string): Promise<T> {
  const { data, error } = await client.from(table).select('*').eq('id', id).maybeSingle();
  if (error) fail(error);
  if (!data) invalid(`${label} nahi mila.`);
  return data as T;
}

function countsOf(product: Product): StockCounts {
  return {
    qty_purchased: Math.max(0, toNumber(product.qty_purchased)),
    qty_available: Math.max(0, toNumber(product.qty_available)),
    qty_reserved: Math.max(0, toNumber(product.qty_reserved)),
    qty_sold: Math.max(0, toNumber(product.qty_sold)),
    qty_returned: Math.max(0, toNumber(product.qty_returned)),
    qty_damaged: Math.max(0, toNumber(product.qty_damaged)),
    qty_unavailable: Math.max(0, toNumber(product.qty_unavailable)),
  };
}

function validateCounts(counts: StockCounts, title: string): void {
  for (const [key, value] of Object.entries(counts)) {
    if (value < 0) {
      invalid(`"${title}" ka stock ${key.replace('qty_', '')} negative ho raha hai. Stock pehle check/theek karein.`);
    }
  }
  const used =
    counts.qty_available + counts.qty_reserved + counts.qty_sold + counts.qty_returned + counts.qty_damaged + counts.qty_unavailable;
  if (used > counts.qty_purchased) {
    invalid(`"${title}" ka stock purchased quantity se zyada ho raha hai. Stock record check karein.`);
  }
}

function transitionStock(
  current: StockCounts,
  from: StockState,
  to: StockState,
  qty: number,
  title: string,
): StockCounts {
  if (from === to) return { ...current };
  const next: StockCounts = { ...current };
  if (from === 'reserved') {
    next.qty_reserved -= qty;
    next.qty_available += qty;
  } else if (from === 'sold') {
    next.qty_sold -= qty;
    next.qty_available += qty;
  } else if (from === 'returned') {
    next.qty_returned -= qty;
    next.qty_available += qty;
  }
  if (to === 'reserved' || to === 'sold' || to === 'returned') {
    if (next.qty_available < qty) {
      invalid(
        `"${title}" ka stock available nahi hai (chahiye ${qty}, available ${next.qty_available}). Pehle stock add karein ya doosra order update karein.`,
      );
    }
    next.qty_available -= qty;
    if (to === 'reserved') next.qty_reserved += qty;
    if (to === 'sold') next.qty_sold += qty;
    if (to === 'returned') next.qty_returned += qty;
  }
  validateCounts(next, title);
  return next;
}

function countsChanged(a: StockCounts, b: StockCounts): boolean {
  return (Object.keys(a) as (keyof StockCounts)[]).some((key) => a[key] !== b[key]);
}

async function updateProductCounts(client: SupabaseClient, productId: string, counts: StockCounts): Promise<void> {
  const { error } = await client
    .from('ravaluxe_products')
    .update({ ...counts, updated_at: new Date().toISOString() })
    .eq('id', productId);
  if (error) fail(error);
}

async function loadProductsByIds(client: SupabaseClient, ids: string[]): Promise<Map<string, Product>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const map = new Map<string, Product>();
  if (unique.length === 0) return map;
  const { data, error } = await client.from('ravaluxe_products').select('*').in('id', unique);
  if (error) fail(error);
  for (const row of (data ?? []) as Product[]) map.set(row.id, row);
  return map;
}

function stockTargetForStatus(status: OrderStatus): StockState {
  if (status === 'delivered') return 'sold';
  if (status === 'returned') return 'returned';
  if ((RESERVED_ORDER_STATUSES as readonly string[]).includes(status)) return 'reserved';
  return 'none';
}

function desiredStockState(
  status: OrderStatus,
  base: StockState,
  product: Product | undefined,
  trackedCarry: boolean,
  title: string,
): StockState {
  const target = stockTargetForStatus(status);
  if (base !== 'none') {
    if (!product) invalid(`"${title}" ka product record nahi mila, is liye stock update nahi ho sakta.`);
    return target;
  }
  if (target === 'none') return 'none';
  if (trackedCarry) {
    if (!product) invalid(`"${title}" ka product record nahi mila, is liye stock update nahi ho sakta.`);
    return target;
  }
  if (target === 'reserved' && product && product.source_method === 'stock_first') return 'reserved';
  return 'none';
}

function mapStockStateForOldItem(item: OrderItem): StockState {
  return item.stock_state;
}

async function saveProductAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const id = uuidOrNull(payload.id, 'Product');
  const existing = id ? await getRow<Product>(client, 'ravaluxe_products', id, 'Product') : null;
  const sku = requiredText(payload.sku, 'SKU', 80);
  const title = requiredText(payload.title, 'Product title', 240);
  const sourceMethod = enumValue(payload.source_method, SOURCE_METHODS, 'Sourcing method', existing?.source_method ?? 'order_first');
  const status = enumValue(payload.status, PRODUCT_STATUSES, 'Product status', existing?.status ?? 'draft');
  const supplierId = uuidOrNull(payload.supplier_id, 'Supplier');
  let supplierName = nullableText(payload.supplier_name, 160);
  if (supplierId) {
    const { data: supplier } = await client.from('ravaluxe_suppliers').select('id, name').eq('id', supplierId).maybeSingle();
    if (!supplier) invalid('Chuna hua supplier nahi mila.');
    if (!supplierName) supplierName = (supplier as { name: string }).name;
  }
  const sourcingId = uuidOrNull(payload.sourcing_id, 'Sourcing entry');

  const { data: duplicate, error: duplicateError } = await client
    .from('ravaluxe_products')
    .select('id')
    .eq('sku', sku)
    .neq('id', id ?? '00000000-0000-0000-0000-000000000000')
    .limit(1)
    .maybeSingle();
  if (duplicateError) fail(duplicateError);
  if (duplicate) invalid(`SKU "${sku}" pehle se kisi product mein use ho raha hai.`);

  if (existing && existing.source_method === 'stock_first' && sourceMethod === 'order_first') {
    const openStock = existing.qty_available + existing.qty_reserved + existing.qty_returned + existing.qty_damaged + existing.qty_unavailable;
    if (openStock > 0) {
      invalid('Stock-first se order-first karne se pehle available/reserved/returned/damaged/unavailable stock clear karein.');
    }
  }

  const baseRow: Record<string, unknown> = {
    sku,
    title,
    brand: nullableText(payload.brand, 120),
    model: nullableText(payload.model, 120),
    supplier_id: supplierId,
    supplier_name: supplierName,
    sourcing_id: sourcingId,
    source_method: sourceMethod,
    status,
    description: nullableText(payload.description, 12000),
    confirmed_details: nullableText(payload.confirmed_details, 8000),
    unconfirmed_details: nullableText(payload.unconfirmed_details, 8000),
    supplier_quoted_price: nullableNumeric(payload.supplier_quoted_price, 'Supplier quoted price', { max: 100000000 }),
    purchase_price: nullableNumeric(payload.purchase_price, 'Purchase price', { max: 100000000 }),
    low_stock_threshold: integer(payload.low_stock_threshold, 'Low stock threshold', { min: 0, max: 100000, fallback: existing?.low_stock_threshold ?? 1 }),
    public_notes: nullableText(payload.public_notes, 4000),
    internal_notes: nullableText(payload.internal_notes, 6000),
    updated_at: new Date().toISOString(),
  };

  if (!existing) {
    const initialStock = sourceMethod === 'stock_first'
      ? integer(payload.initial_stock, 'Initial stock', { min: 0, max: 100000, fallback: 0 })
      : 0;
    baseRow.qty_purchased = initialStock;
    baseRow.qty_available = initialStock;
    baseRow.qty_reserved = 0;
    baseRow.qty_sold = 0;
    baseRow.qty_returned = 0;
    baseRow.qty_damaged = 0;
    baseRow.qty_unavailable = 0;
    const created = await insertAndGet<Product>(client, 'ravaluxe_products', baseRow, 'Product');
    await logActivity('product_create', 'product', created.id, `Product banaya: ${sku} - ${title}`);
    return { message: 'Product save ho gaya.', data: { id: created.id } };
  }

  const { error } = await client.from('ravaluxe_products').update(baseRow).eq('id', existing.id);
  if (error) {
    if (isUniqueViolation(error)) invalid(`SKU "${sku}" pehle se use ho raha hai.`);
    fail(error);
  }
  await logActivity('product_update', 'product', existing.id, `Product update hua: ${sku} - ${title}`);
  return { message: 'Product update ho gaya.', data: { id: existing.id } };
}

async function deleteProductAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Product');
  const product = await getRow<Product>(client, 'ravaluxe_products', id, 'Product');
  const { data: used, error: usedError } = await client
    .from('ravaluxe_order_items')
    .select('id')
    .eq('product_id', id)
    .limit(1)
    .maybeSingle();
  if (usedError) fail(usedError);
  if (used) invalid('Ye product orders mein use ho chuka hai, is liye delete nahi kar sakte. Isko Archive karein.');
  const { data: mediaRows } = await client.from('ravaluxe_media').select('storage_path').eq('product_id', id);
  await removeStoragePaths(((mediaRows ?? []) as { storage_path: string | null }[]).map((row) => row.storage_path ?? '').filter(Boolean));
  const { error } = await client.from('ravaluxe_products').delete().eq('id', id);
  if (error) fail(error);
  await logActivity('product_delete', 'product', id, `Product delete hua: ${product.sku} - ${product.title}`);
  return { message: 'Product delete ho gaya.' };
}

async function addStockAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const productId = requiredUuid(payload.product_id, 'Product');
  const qty = integer(payload.qty, 'Stock quantity', { min: 1, max: 100000 });
  const product = await getRow<Product>(client, 'ravaluxe_products', productId, 'Product');
  if (product.source_method !== 'stock_first') {
    invalid('Order-first product mein stock add karne se pehle source method "Pehle se stock khareedna" karein.');
  }
  const counts = countsOf(product);
  counts.qty_purchased += qty;
  counts.qty_available += qty;
  await updateProductCounts(client, productId, counts);
  if (product.status === 'out_of_stock') {
    await client.from('ravaluxe_products').update({ status: 'ready_to_list', updated_at: new Date().toISOString() }).eq('id', productId);
  }
  await logActivity('stock_add', 'product', productId, `Stock add hua: ${product.sku} +${qty}`);
  return { message: `${qty} watch stock mein add ho gayi.` };
}

async function adjustStockAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const productId = requiredUuid(payload.product_id, 'Product');
  const product = await getRow<Product>(client, 'ravaluxe_products', productId, 'Product');
  if (product.source_method !== 'stock_first') invalid('Stock adjust sirf stock-first products ke liye hai.');
  const qty = integer(payload.qty, 'Stock quantity', { min: 1, max: 100000 });
  const action = enumValue(payload.adjustment, ['mark_damaged', 'mark_unavailable', 'returned_to_available', 'returned_to_damaged'] as const, 'Stock adjustment');
  const counts = countsOf(product);
  if (action === 'mark_damaged') {
    if (counts.qty_available < qty) invalid('Itna available stock nahi hai.');
    counts.qty_available -= qty;
    counts.qty_damaged += qty;
  } else if (action === 'mark_unavailable') {
    if (counts.qty_available < qty) invalid('Itna available stock nahi hai.');
    counts.qty_available -= qty;
    counts.qty_unavailable += qty;
  } else if (action === 'returned_to_available') {
    if (counts.qty_returned < qty) invalid('Itna returned stock nahi hai.');
    counts.qty_returned -= qty;
    counts.qty_available += qty;
  } else if (action === 'returned_to_damaged') {
    if (counts.qty_returned < qty) invalid('Itna returned stock nahi hai.');
    counts.qty_returned -= qty;
    counts.qty_damaged += qty;
  }
  validateCounts(counts, product.title);
  await updateProductCounts(client, productId, counts);
  const labels: Record<typeof action, string> = {
    mark_damaged: 'damaged mark hua',
    mark_unavailable: 'unavailable mark hua',
    returned_to_available: 'wapas available stock mein aaya',
    returned_to_damaged: 'returned se damaged mein gaya',
  };
  await logActivity('stock_adjust', 'product', productId, `${product.sku}: ${qty} watch ${labels[action]}.`);
  return { message: `${qty} watch ${labels[action]}.` };
}

async function saveSupplierAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const id = uuidOrNull(payload.id, 'Supplier');
  const row: Record<string, unknown> = {
    name: requiredText(payload.name, 'Supplier ka naam', 160),
    contact_name: nullableText(payload.contact_name, 120),
    phone: nullableText(payload.phone, 80),
    whatsapp_group: nullableText(payload.whatsapp_group, 500),
    source: nullableText(payload.source, 200),
    notes: nullableText(payload.notes, 4000),
    updated_at: new Date().toISOString(),
  };
  if (id) {
    await getRow(client, 'ravaluxe_suppliers', id, 'Supplier');
    const { error } = await client.from('ravaluxe_suppliers').update(row).eq('id', id);
    if (error) fail(error);
    await logActivity('supplier_update', 'supplier', id, `Supplier update hua: ${row.name}`);
    return { message: 'Supplier update ho gaya.', data: { id } };
  }
  const created = await insertAndGet<{ id: string }>(client, 'ravaluxe_suppliers', row, 'Supplier');
  await logActivity('supplier_create', 'supplier', created.id, `Supplier add hua: ${row.name}`);
  return { message: 'Supplier add ho gaya.', data: { id: created.id } };
}

async function deleteSupplierAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Supplier');
  const supplier = await getRow<{ name: string }>(client, 'ravaluxe_suppliers', id, 'Supplier');
  const { error } = await client.from('ravaluxe_suppliers').delete().eq('id', id);
  if (error) fail(error);
  await logActivity('supplier_delete', 'supplier', id, `Supplier delete hua: ${supplier.name}`);
  return { message: 'Supplier delete ho gaya.' };
}

async function saveSourcingAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const id = uuidOrNull(payload.id, 'Sourcing entry');
  const supplierId = uuidOrNull(payload.supplier_id, 'Supplier');
  let supplierName = nullableText(payload.supplier_name, 160);
  if (supplierId) {
    const { data: supplier } = await client.from('ravaluxe_suppliers').select('name').eq('id', supplierId).maybeSingle();
    if (!supplier) invalid('Chuna hua supplier nahi mila.');
    if (!supplierName) supplierName = (supplier as { name: string }).name;
  }
  const rawText = nullableText(payload.raw_text, 12000);
  const notes = nullableText(payload.notes, 4000);
  if (!rawText && !notes && !supplierName) invalid('Supplier ka message, supplier ka naam ya notes mein se kuch to likhein.');
  const row: Record<string, unknown> = {
    supplier_id: supplierId,
    supplier_name: supplierName,
    raw_text: rawText,
    source_date: dateValue(payload.source_date, 'Source date', null),
    quoted_price: nullableNumeric(payload.quoted_price, 'Quoted price', { max: 100000000 }),
    availability_status: enumValue(payload.availability_status, AVAILABILITY_STATUSES, 'Availability status', 'not_checked'),
    notes,
    updated_at: new Date().toISOString(),
  };
  if (id) {
    await getRow(client, 'ravaluxe_sourcing_entries', id, 'Sourcing entry');
    const { error } = await client.from('ravaluxe_sourcing_entries').update(row).eq('id', id);
    if (error) fail(error);
    await logActivity('sourcing_update', 'sourcing', id, `Sourcing entry update hui${supplierName ? `: ${supplierName}` : ''}.`);
    return { message: 'Sourcing entry update ho gayi.', data: { id } };
  }
  const created = await insertAndGet<{ id: string }>(client, 'ravaluxe_sourcing_entries', row, 'Sourcing entry');
  await logActivity('sourcing_create', 'sourcing', created.id, `Nayi sourcing entry add hui${supplierName ? `: ${supplierName}` : ''}.`);
  return { message: 'Sourcing entry save ho gayi.', data: { id: created.id } };
}

async function deleteSourcingAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Sourcing entry');
  await getRow(client, 'ravaluxe_sourcing_entries', id, 'Sourcing entry');
  const { data: mediaRows } = await client.from('ravaluxe_media').select('storage_path').eq('sourcing_id', id);
  await removeStoragePaths(((mediaRows ?? []) as { storage_path: string | null }[]).map((row) => row.storage_path ?? '').filter(Boolean));
  const { error } = await client.from('ravaluxe_sourcing_entries').delete().eq('id', id);
  if (error) fail(error);
  await logActivity('sourcing_delete', 'sourcing', id, 'Sourcing entry delete hui.');
  return { message: 'Sourcing entry delete ho gayi.' };
}

async function saveTripAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const id = uuidOrNull(payload.id, 'Trip');
  const supplierId = uuidOrNull(payload.supplier_id, 'Supplier');
  let supplierName = nullableText(payload.supplier_name, 160);
  if (supplierId) {
    const { data: supplier } = await client.from('ravaluxe_suppliers').select('name').eq('id', supplierId).maybeSingle();
    if (!supplier) invalid('Chuna hua supplier nahi mila.');
    if (!supplierName) supplierName = (supplier as { name: string }).name;
  }
  const row: Record<string, unknown> = {
    title: nullableText(payload.title, 160),
    trip_date: requiredDate(payload.trip_date, 'Trip date', todayPkt()),
    supplier_id: supplierId,
    supplier_name: supplierName,
    total_petrol: numeric(payload.total_petrol, 'Total petrol', { max: 10000000, fallback: 0 }),
    extra_cost: numeric(payload.extra_cost, 'Extra cost', { max: 10000000, fallback: 0 }),
    extra_cost_note: nullableText(payload.extra_cost_note, 500),
    notes: nullableText(payload.notes, 3000),
    updated_at: new Date().toISOString(),
  };
  if (id) {
    await getRow(client, 'ravaluxe_purchase_trips', id, 'Purchase trip');
    const { error } = await client.from('ravaluxe_purchase_trips').update(row).eq('id', id);
    if (error) fail(error);
    await logActivity('trip_update', 'trip', id, `Purchase trip update hua (${row.trip_date}).`);
    return { message: 'Purchase trip update ho gaya.', data: { id } };
  }
  const created = await insertAndGet<{ id: string }>(client, 'ravaluxe_purchase_trips', row, 'Purchase trip');
  await logActivity('trip_create', 'trip', created.id, `Purchase trip add hua (${row.trip_date}).`);
  return { message: 'Purchase trip save ho gaya.', data: { id: created.id } };
}

async function addPurchaseItemAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const tripId = requiredUuid(payload.trip_id, 'Purchase trip');
  await getRow(client, 'ravaluxe_purchase_trips', tripId, 'Purchase trip');
  const productId = uuidOrNull(payload.product_id, 'Product');
  const product = productId ? await getRow<Product>(client, 'ravaluxe_products', productId, 'Product') : null;
  const productName = requiredText(payload.product_name || product?.title || '', 'Watch ka naam', 240);
  const qty = integer(payload.qty, 'Quantity', { min: 1, max: 10000 });
  const actualUnitPrice = numeric(payload.actual_unit_price, 'Actual purchase price', { max: 100000000 });
  const quotedUnitPrice = nullableNumeric(payload.quoted_unit_price, 'Quoted price', { max: 100000000 });
  const receiveStock = boolValue(payload.receive_stock);
  if (receiveStock && !product) invalid('Stock mein add karne ke liye product select karein.');
  if (receiveStock && product && product.source_method !== 'stock_first') {
    invalid('Order-first product se stock add nahi ho sakta. Pehle product ko stock-first karein.');
  }

  if (product) {
    const counts = countsOf(product);
    if (receiveStock) {
      counts.qty_purchased += qty;
      counts.qty_available += qty;
      validateCounts(counts, product.title);
    }
    const updateRow: Record<string, unknown> = {
      purchase_price: actualUnitPrice,
      updated_at: new Date().toISOString(),
      ...(receiveStock ? counts : {}),
    };
    const { error: productError } = await client.from('ravaluxe_products').update(updateRow).eq('id', product.id);
    if (productError) fail(productError);
  }

  const row = {
    trip_id: tripId,
    product_id: productId,
    product_name: productName,
    sku: nullableText(payload.sku, 80) || product?.sku || null,
    qty,
    actual_unit_price: actualUnitPrice,
    quoted_unit_price: quotedUnitPrice,
    stock_added: receiveStock && Boolean(productId),
    notes: nullableText(payload.notes, 2000),
  };
  const created = await insertAndGet<{ id: string }>(client, 'ravaluxe_purchase_items', row, 'Purchase item');
  await logActivity(
    'purchase_item_add',
    'trip',
    tripId,
    `${productName} × ${qty} purchase record hua @ Rs ${actualUnitPrice}${receiveStock ? ' (stock add)' : ''}.`,
  );
  return { message: 'Purchase item add ho gaya.', data: { id: created.id } };
}

async function recalcProductPurchasePrice(client: SupabaseClient, productId: string): Promise<void> {
  const { data, error } = await client
    .from('ravaluxe_purchase_items')
    .select('actual_unit_price')
    .eq('product_id', productId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error('Purchase price recalc failed:', error.message);
    return;
  }
  if (data && typeof (data as { actual_unit_price?: unknown }).actual_unit_price !== 'undefined') {
    await client
      .from('ravaluxe_products')
      .update({ purchase_price: toNumber((data as { actual_unit_price: number }).actual_unit_price), updated_at: new Date().toISOString() })
      .eq('id', productId);
  }
}

async function reversePurchaseStock(client: SupabaseClient, item: PurchaseItem, label: string): Promise<void> {
  if (!item.stock_added || !item.product_id) return;
  const product = await getRow<Product>(client, 'ravaluxe_products', item.product_id, 'Product');
  const counts = countsOf(product);
  const qty = toNumber(item.qty);
  const otherUsed = counts.qty_reserved + counts.qty_sold + counts.qty_returned + counts.qty_damaged + counts.qty_unavailable;
  if (counts.qty_available < qty) {
    invalid(`"${product.title}" ka kuch stock use ho chuka hai (${label}). Pehle stock adjust karein, phir delete karein.`);
  }
  if (counts.qty_purchased - qty < otherUsed) {
    invalid(`"${product.title}" ke watches orders/reserved/returned mein use ho chuke hain. Pehle unko handle karein.`);
  }
  counts.qty_purchased -= qty;
  counts.qty_available -= qty;
  validateCounts(counts, product.title);
  await updateProductCounts(client, product.id, counts);
}

async function deletePurchaseItemAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Purchase item');
  const item = await getRow<PurchaseItem>(client, 'ravaluxe_purchase_items', id, 'Purchase item');
  await reversePurchaseStock(client, item, 'purchase item delete');
  const { error } = await client.from('ravaluxe_purchase_items').delete().eq('id', id);
  if (error) fail(error);
  if (item.product_id) await recalcProductPurchasePrice(client, item.product_id);
  await logActivity('purchase_item_delete', 'trip', item.trip_id, `Purchase item delete hua: ${item.product_name} × ${item.qty}`);
  return { message: 'Purchase item delete ho gaya.' };
}

async function deleteTripAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Purchase trip');
  await getRow(client, 'ravaluxe_purchase_trips', id, 'Purchase trip');
  const { data: itemRows, error: itemError } = await client
    .from('ravaluxe_purchase_items')
    .select('*')
    .eq('trip_id', id);
  if (itemError) fail(itemError);
  const items = (itemRows ?? []) as PurchaseItem[];
  const toReverse = items.filter((item) => item.stock_added && item.product_id);
  const productIds = Array.from(new Set(toReverse.map((item) => item.product_id as string)));
  const products = await loadProductsByIds(client, productIds);
  const nextCounts = new Map<string, StockCounts>();
  for (const item of toReverse) {
    const productId = item.product_id as string;
    const product = products.get(productId);
    if (!product) continue;
    const current = nextCounts.get(productId) ?? countsOf(product);
    const qty = toNumber(item.qty);
    const otherUsed = current.qty_reserved + current.qty_sold + current.qty_returned + current.qty_damaged + current.qty_unavailable;
    if (current.qty_available < qty || current.qty_purchased - qty < otherUsed) {
      invalid(
        `"${product.title}" ka stock use ho chuka hai ya available kam hai, is liye trip delete nahi ho sakti. Pehle stock check karein.`,
      );
    }
    current.qty_purchased -= qty;
    current.qty_available -= qty;
    validateCounts(current, product.title);
    nextCounts.set(productId, current);
  }
  for (const [productId, counts] of nextCounts.entries()) {
    await updateProductCounts(client, productId, counts);
  }
  const { error } = await client.from('ravaluxe_purchase_trips').delete().eq('id', id);
  if (error) fail(error);
  await logActivity('trip_delete', 'trip', id, 'Purchase trip delete hui.');
  return { message: 'Purchase trip delete ho gayi.' };
}

async function saveCustomerAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const id = uuidOrNull(payload.id, 'Customer');
  const name = requiredText(payload.name, 'Customer ka naam', 160);
  const phoneRaw = requiredText(payload.phone, 'Customer ka phone', 60);
  const phone = normalizePhone(phoneRaw);
  if (phone.length < 10 || phone.length > 15) invalid('Customer ka phone number theek likhein (misal: 03001234567).');
  const phoneDisplay = nullableText(payload.phone_display, 60) || phoneRaw;
  const { data: duplicate, error: duplicateError } = await client
    .from('ravaluxe_customers')
    .select('id')
    .eq('phone', phone)
    .neq('id', id ?? '00000000-0000-0000-0000-000000000000')
    .limit(1)
    .maybeSingle();
  if (duplicateError) fail(duplicateError);
  if (duplicate) invalid('Ye phone number pehle se kisi customer ke paas hai.');

  const row: Record<string, unknown> = {
    name,
    phone,
    phone_display: phoneDisplay,
    city: nullableText(payload.city, 120),
    address: nullableText(payload.address, 1000),
    notes: nullableText(payload.notes, 3000),
    updated_at: new Date().toISOString(),
  };
  const now = new Date().toISOString();
  if (id) {
    await getRow(client, 'ravaluxe_customers', id, 'Customer');
    const { error } = await client.from('ravaluxe_customers').update(row).eq('id', id);
    if (error) fail(error);
    const { error: orderError } = await client
      .from('ravaluxe_orders')
      .update({
        customer_name: name,
        customer_phone: phone,
        customer_phone_display: phoneDisplay,
        customer_city: row.city,
        customer_address: row.address,
        updated_at: now,
      })
      .eq('customer_id', id);
    if (orderError) fail(orderError);
    await logActivity('customer_update', 'customer', id, `Customer update hua: ${name} (${phoneDisplay})`);
    return { message: 'Customer update ho gaya aur orders mein bhi naya data aa gaya.', data: { id } };
  }
  const created = await insertAndGet<{ id: string }>(client, 'ravaluxe_customers', row, 'Customer');
  await logActivity('customer_create', 'customer', created.id, `Customer add hua: ${name} (${phoneDisplay})`);
  return { message: 'Customer add ho gaya.', data: { id: created.id } };
}

async function deleteCustomerAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Customer');
  const customer = await getRow<Customer>(client, 'ravaluxe_customers', id, 'Customer');
  const { error } = await client.from('ravaluxe_customers').delete().eq('id', id);
  if (error) fail(error);
  await logActivity('customer_delete', 'customer', id, `Customer delete hua: ${customer.name} (${customer.phone_display ?? customer.phone}). Orders ka data mehfooz hai.`);
  return { message: 'Customer delete ho gaya. Orders ka purana data mehfooz rahega.' };
}

async function resolveCustomer(
  client: SupabaseClient,
  input: { name: string; phone: string; phoneDisplay: string; city: string | null; address: string | null },
): Promise<Customer> {
  const { data: existingData, error } = await client
    .from('ravaluxe_customers')
    .select('*')
    .eq('phone', input.phone)
    .maybeSingle();
  if (error) fail(error);
  if (existingData) {
    const existing = existingData as Customer;
    const updateRow = {
      name: input.name,
      phone_display: input.phoneDisplay,
      city: input.city,
      address: input.address,
      updated_at: new Date().toISOString(),
    };
    const { data: updated, error: updateError } = await client
      .from('ravaluxe_customers')
      .update(updateRow)
      .eq('id', existing.id)
      .select('*')
      .single();
    if (updateError) fail(updateError);
    return updated as Customer;
  }
  return insertAndGet<Customer>(
    client,
    'ravaluxe_customers',
    {
      name: input.name,
      phone: input.phone,
      phone_display: input.phoneDisplay,
      city: input.city,
      address: input.address,
      notes: null,
    },
    'Customer',
  );
}

function makeOrderNo(): string {
  const date = todayPkt().replace(/-/g, '');
  const random = Math.floor(1000 + Math.random() * 9000);
  return `RL-${date}-${random}`;
}

type PlannedOrderItem = {
  id: string | null;
  matchOld: OrderItem | null;
  product_id: string | null;
  sku: string | null;
  title: string;
  qty: number;
  unit_price: number;
  unit_cost: number;
  purchase_status: PurchaseItemStatus;
  baseState: StockState;
  trackedCarry: boolean;
  finalState: StockState;
};

async function saveOrderAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const orderId = uuidOrNull(payload.id, 'Order');
  const existing = orderId ? await getRow<Order>(client, 'ravaluxe_orders', orderId, 'Order') : null;
  const existingItems = existing ? await loadOrderItems(client, existing.id) : [];

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  if (rawItems.length === 0) invalid('Kam az kam ek watch item add karein.');
  if (rawItems.length > 50) invalid('Ek order mein 50 se zyada items add nahi kar sakte.');

  const rawProductIds = rawItems
    .map((row) => (row && typeof row === 'object' ? uuidOrNull((row as Payload).product_id, 'Product') : null))
    .filter((value): value is string => Boolean(value));
  const allProductIds = Array.from(new Set([...existingItems.map((item) => item.product_id).filter((value): value is string => Boolean(value)), ...rawProductIds]));
  const productsMap = await loadProductsByIds(client, allProductIds);

  const planned: PlannedOrderItem[] = rawItems.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid('Order item sahi nahi hai.');
    const row = raw as Payload;
    const productId = uuidOrNull(row.product_id, 'Product');
    const product = productId ? productsMap.get(productId) : undefined;
    if (productId && !product) invalid('Chuna hua product nahi mila.');
    const title = text(row.title, 240) || product?.title || '';
    if (!title) invalid('Har item ka watch naam likhein.');
    const qty = integer(row.qty, 'Item quantity', { min: 1, max: 1000, fallback: 1 });
    const unitPrice = numeric(row.unit_price, 'Item selling price', { max: 100000000, fallback: 0 });
    const unitCost = numeric(row.unit_cost, 'Item cost', { max: 100000000, fallback: 0 });
    const purchaseStatus = enumValue(row.purchase_status, ITEM_PURCHASE_STATUSES, 'Item purchase status', 'pending');
    const rawId = text(row.id, 60);
    return {
      id: rawId || null,
      matchOld: null,
      product_id: productId,
      sku: text(row.sku, 80) || product?.sku || null,
      title,
      qty,
      unit_price: unitPrice,
      unit_cost: unitCost,
      purchase_status: purchaseStatus,
      baseState: 'none',
      trackedCarry: false,
      finalState: 'none',
    };
  });

  const oldById = new Map(existingItems.map((item) => [item.id, item]));
  const usedOldIds = new Set<string>();
  for (const item of planned) {
    const match = item.id ? oldById.get(item.id) : undefined;
    if (match && !usedOldIds.has(match.id)) {
      item.matchOld = match;
      usedOldIds.add(match.id);
    } else {
      item.id = null;
    }
  }
  const removedItems = existingItems.filter((item) => !usedOldIds.has(item.id));
  const newStatus = enumValue(payload.status, ORDER_STATUSES, 'Order status', existing?.status ?? 'new_inquiry');
  const countsMap = new Map<string, StockCounts>();
  const originalCounts = new Map<string, StockCounts>();
  for (const product of productsMap.values()) {
    const counts = countsOf(product);
    originalCounts.set(product.id, counts);
    countsMap.set(product.id, { ...counts });
  }

  function applyTransition(productId: string, from: StockState, to: StockState, qty: number): void {
    if (from === to) return;
    const product = productsMap.get(productId);
    if (!product) invalid('Order item ka product record nahi mila, stock update nahi ho sakta.');
    const current = countsMap.get(productId) ?? countsOf(product);
    const next = transitionStock(current, from, to, qty, product.title);
    countsMap.set(productId, next);
  }

  for (const oldItem of removedItems) {
    if (oldItem.stock_state !== 'none') {
      if (!oldItem.product_id) invalid('Purane item ka product record nahi mila.');
      applyTransition(oldItem.product_id, mapStockStateForOldItem(oldItem), 'none', oldItem.qty);
    }
  }
  for (const item of planned) {
    if (item.matchOld) {
      const productChanged = item.matchOld.product_id !== item.product_id;
      const qtyChanged = item.matchOld.qty !== item.qty;
      if (productChanged || qtyChanged) {
        if (item.matchOld.stock_state !== 'none') {
          if (!item.matchOld.product_id) invalid('Purane item ka product record nahi mila.');
          applyTransition(item.matchOld.product_id, mapStockStateForOldItem(item.matchOld), 'none', item.matchOld.qty);
        }
        item.baseState = 'none';
        item.trackedCarry = !productChanged && item.matchOld.stock_state !== 'none';
      } else {
        item.baseState = item.matchOld.stock_state;
      }
    }
    const product = item.product_id ? productsMap.get(item.product_id) : undefined;
    const desired = item.product_id
      ? desiredStockState(newStatus, item.baseState, product, item.trackedCarry, item.title)
      : 'none';
    if (item.product_id) applyTransition(item.product_id, item.baseState, desired, item.qty);
    item.finalState = desired;
  }

  const customerName = requiredText(payload.customer_name, 'Customer ka naam', 160);
  const phoneRaw = requiredText(payload.customer_phone, 'Customer ka phone', 60);
  const customerPhone = normalizePhone(phoneRaw);
  if (customerPhone.length < 10 || customerPhone.length > 15) {
    invalid('Customer ka phone number theek likhein (misal: 03001234567).');
  }
  const customerPhoneDisplay = nullableText(payload.customer_phone_display, 60) || phoneRaw;
  const customerCity = nullableText(payload.customer_city, 120);
  const customerAddress = nullableText(payload.customer_address, 1000);

  let orderNo = text(payload.order_no, 60);
  if (!orderNo) {
    if (existing) {
      orderNo = existing.order_no;
    } else {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const candidate = makeOrderNo();
        const { data: exists } = await client.from('ravaluxe_orders').select('id').eq('order_no', candidate).limit(1).maybeSingle();
        if (!exists) {
          orderNo = candidate;
          break;
        }
      }
      if (!orderNo) invalid('Order number generate nahi ho saka. Dobara try karein.');
    }
  }
  const { data: duplicateOrder, error: duplicateOrderError } = await client
    .from('ravaluxe_orders')
    .select('id')
    .eq('order_no', orderNo)
    .neq('id', existing?.id ?? '00000000-0000-0000-0000-000000000000')
    .limit(1)
    .maybeSingle();
  if (duplicateOrderError) fail(duplicateOrderError);
  if (duplicateOrder) invalid(`Order number "${orderNo}" pehle se use ho chuka hai.`);

  const discount = numeric(payload.discount, 'Discount', { max: 100000000, fallback: 0 });
  const deliveryCharged = numeric(payload.delivery_charged, 'Delivery charge', { max: 10000000, fallback: 0 });
  const advanceStatus = enumValue(payload.advance_status, ADVANCE_STATUSES, 'Advance status', existing?.advance_status ?? 'not_requested');
  const advanceAmountInput = numeric(
    payload.advance_amount,
    'Advance received amount',
    { max: 100000000, fallback: existing?.advance_amount ?? 0 },
  );
  const advanceRequestedAmount = numeric(
    payload.advance_requested_amount,
    'Advance requested amount',
    { max: 100000000, fallback: existing?.advance_requested_amount ?? 0 },
  );
  if (advanceStatus === 'paid' && advanceAmountInput <= 0) invalid('Advance paid hai to mila hua advance amount likhein.');
  const safeAdvanceAmount = advanceStatus === 'paid' ? advanceAmountInput : 0;
  const totals = calculateOrderTotals(planned, discount, deliveryCharged, safeAdvanceAmount);
  if (advanceStatus === 'paid' && safeAdvanceAmount > totals.total) invalid('Advance amount order total se zyada nahi ho sakta.');

  const supplierStatus = enumValue(payload.supplier_status, SUPPLIER_STATUSES, 'Supplier status', existing?.supplier_status ?? 'to_confirm');
  const purchaseStatus = enumValue(payload.purchase_status, PURCHASE_STATUSES, 'Purchase status', existing?.purchase_status ?? 'needed');
  const sourceChannel = enumValue(payload.source_channel, CHANNELS, 'Source channel', existing?.source_channel ?? 'whatsapp');
  const pickupStatus = enumValue(payload.pickup_status, PICKUP_STATUSES, 'Courier pickup status', existing?.pickup_status ?? 'not_booked');
  const orderDate = requiredDate(payload.order_date, 'Order date', existing?.order_date ?? todayPkt());
  const settings = existing ? null : await getSettingsRow();
  const packaging = existing
    ? existing.packaging_snapshot ?? {}
    : packingSnapshot(settings as RavaluxeSettings);
  const packagingTotal = existing
    ? toNumber(existing.packaging_total)
    : toNumber(packaging.total);

  const now = new Date().toISOString();
  const deliveryAttempts = integer(payload.delivery_attempts, 'Delivery attempts', { min: 0, max: 1000, fallback: existing?.delivery_attempts ?? 0 });
  const deliveredAt = newStatus === 'delivered' ? existing?.delivered_at ?? now : null;

  let customer: Customer;
  try {
    customer = await resolveCustomer(client, {
      name: customerName,
      phone: customerPhone,
      phoneDisplay: customerPhoneDisplay,
      city: customerCity,
      address: customerAddress,
    });
  } catch (error) {
    if (isUniqueViolation(error)) invalid('Customer record mein masla aaya. Dobara try karein.');
    fail(error);
  }

  const orderRow: Record<string, unknown> = {
    order_no: orderNo,
    customer_id: customer.id,
    customer_name: customer.name,
    customer_phone: customer.phone,
    customer_phone_display: customer.phone_display,
    customer_city: customer.city,
    customer_address: customer.address,
    source_channel: sourceChannel,
    status: newStatus,
    supplier_status: supplierStatus,
    purchase_status: purchaseStatus,
    order_date: orderDate,
    expected_delivery_date: dateValue(payload.expected_delivery_date, 'Expected delivery date', existing?.expected_delivery_date ?? null),
    notes: nullableText(payload.notes, 4000),
    customer_notes: nullableText(payload.customer_notes, 3000),
    items_subtotal: totals.itemsSubtotal,
    discount,
    delivery_charged: deliveryCharged,
    total: totals.total,
    advance_status: advanceStatus,
    advance_requested_amount: advanceRequestedAmount,
    advance_amount: safeAdvanceAmount,
    advance_requested_at: dateValue(payload.advance_requested_at, 'Advance requested date', existing?.advance_requested_at ?? null),
    advance_received_at: advanceStatus === 'paid'
      ? dateValue(payload.advance_received_at, 'Advance received date', existing?.advance_received_at ?? todayPkt())
      : dateValue(payload.advance_received_at, 'Advance received date', existing?.advance_received_at ?? null),
    cod_amount: totals.codAmount,
    courier_name: nullableText(payload.courier_name, 120),
    tracking_number: nullableText(payload.tracking_number, 120),
    booking_date: dateValue(payload.booking_date, 'Booking date', existing?.booking_date ?? null),
    pickup_status: pickupStatus,
    pickup_date: dateValue(payload.pickup_date, 'Pickup date', existing?.pickup_date ?? null),
    delivery_attempts: deliveryAttempts,
    delivered_at: deliveredAt,
    actual_courier_cost: nullableNumeric(
      payload.actual_courier_cost,
      'Actual courier cost',
      { max: 10000000 },
    ),
    platform_fee: numeric(payload.platform_fee, 'Platform fee', { max: 10000000, fallback: 0 }),
    payment_fee: numeric(payload.payment_fee, 'Payment fee', { max: 10000000, fallback: 0 }),
    return_reattempt_cost: numeric(payload.return_reattempt_cost, 'Return / reattempt cost', { max: 10000000, fallback: 0 }),
    other_cost: numeric(payload.other_cost, 'Other cost', { max: 10000000, fallback: 0 }),
    other_cost_note: nullableText(payload.other_cost_note, 1000),
    packaging_snapshot: packaging,
    packaging_total: packagingTotal,
    updated_at: now,
  };

  let order: Order;
  try {
    if (existing) {
      const { data, error } = await client
        .from('ravaluxe_orders')
        .update(orderRow)
        .eq('id', existing.id)
        .select('*')
        .single();
      if (error) fail(error);
      order = data as Order;
    } else {
      const { data, error } = await client.from('ravaluxe_orders').insert(orderRow).select('*').single();
      if (error) fail(error);
      order = data as Order;
    }
  } catch (error) {
    if (isUniqueViolation(error)) invalid(`Order number "${orderNo}" pehle se use ho chuka hai.`);
    throw error;
  }

  if (removedItems.length > 0) {
    const { error } = await client.from('ravaluxe_order_items').delete().in('id', removedItems.map((item) => item.id));
    if (error) fail(error);
  }

  for (const item of planned) {
    const itemRow = {
      product_id: item.product_id,
      sku: item.sku,
      title: item.title,
      qty: item.qty,
      unit_price: item.unit_price,
      unit_cost: item.unit_cost,
      purchase_status: item.purchase_status,
      stock_state: item.finalState,
    };
    if (item.matchOld) {
      const { error } = await client.from('ravaluxe_order_items').update(itemRow).eq('id', item.matchOld.id);
      if (error) fail(error);
    } else {
      const { error } = await client.from('ravaluxe_order_items').insert({ ...itemRow, order_id: order.id });
      if (error) fail(error);
    }
  }

  for (const [productId, counts] of countsMap.entries()) {
    const original = originalCounts.get(productId);
    if (original && countsChanged(original, counts)) {
      await updateProductCounts(client, productId, counts);
    }
  }

  if (!existing) {
    const { error } = await client.from('ravaluxe_order_status_history').insert({
      order_id: order.id,
      status: newStatus,
      note: null,
    });
    if (error) fail(error);
  } else if (existing.status !== newStatus) {
    const { error } = await client.from('ravaluxe_order_status_history').insert({
      order_id: order.id,
      status: newStatus,
      note: null,
    });
    if (error) fail(error);
  }

  await logActivity(
    existing ? 'order_update' : 'order_create',
    'order',
    order.id,
    `${existing ? 'Order update hua' : 'Naya order bana'}: ${orderNo} — ${customer.name} (${totals.total}).`,
  );
  return { message: existing ? 'Order update ho gaya.' : 'Order save ho gaya.', data: { id: order.id } };
}

async function loadOrderItems(client: SupabaseClient, orderId: string): Promise<OrderItem[]> {
  const { data, error } = await client.from('ravaluxe_order_items').select('*').eq('order_id', orderId).order('created_at', { ascending: true });
  if (error) fail(error);
  return (data ?? []) as OrderItem[];
}

async function updateOrderStatusAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const orderId = requiredUuid(payload.id, 'Order');
  const order = await getRow<Order>(client, 'ravaluxe_orders', orderId, 'Order');
  const newStatus = enumValue(payload.status, ORDER_STATUSES, 'Order status');
  const note = nullableText(payload.note, 500);
  const items = await loadOrderItems(client, order.id);
  const products = await loadProductsByIds(client, items.map((item) => item.product_id).filter((value): value is string => Boolean(value)));
  const countsMap = new Map<string, StockCounts>();
  const original = new Map<string, StockCounts>();
  for (const product of products.values()) {
    const counts = countsOf(product);
    original.set(product.id, counts);
    countsMap.set(product.id, { ...counts });
  }
  const finalStates = new Map<string, StockState>();
  for (const item of items) {
    if (!item.product_id) {
      finalStates.set(item.id, 'none');
      continue;
    }
    const product = products.get(item.product_id);
    if (!product) invalid('Order item ka product record nahi mila, stock update nahi ho sakta.');
    const desired = desiredStockState(newStatus, item.stock_state, product, false, item.title);
    if (item.stock_state !== desired) {
      const current = countsMap.get(item.product_id) ?? countsOf(product);
      countsMap.set(item.product_id, transitionStock(current, item.stock_state, desired, item.qty, product.title));
    }
    finalStates.set(item.id, desired);
  }
  for (const [productId, counts] of countsMap.entries()) {
    const before = original.get(productId);
    if (before && countsChanged(before, counts)) await updateProductCounts(client, productId, counts);
  }
  for (const item of items) {
    const finalState = finalStates.get(item.id) ?? 'none';
    if (finalState !== item.stock_state) {
      const { error } = await client.from('ravaluxe_order_items').update({ stock_state: finalState }).eq('id', item.id);
      if (error) fail(error);
    }
  }
  const now = new Date().toISOString();
  const updateRow: Record<string, unknown> = {
    status: newStatus,
    updated_at: now,
    delivered_at: newStatus === 'delivered' ? order.delivered_at ?? now : null,
  };
  const { error } = await client.from('ravaluxe_orders').update(updateRow).eq('id', order.id);
  if (error) fail(error);
  if (order.status !== newStatus || note) {
    const { error: historyError } = await client.from('ravaluxe_order_status_history').insert({
      order_id: order.id,
      status: newStatus,
      note,
    });
    if (historyError) fail(historyError);
  }
  await logActivity(
    'order_status',
    'order',
    order.id,
    `Order ${order.order_no}: status "${order.status}" se "${newStatus}" kiya.${note ? ` Note: ${note}` : ''}`,
  );
  return { message: `Order status "${newStatus}" set ho gaya.` };
}

async function deleteOrderAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const orderId = requiredUuid(payload.id, 'Order');
  const order = await getRow<Order>(client, 'ravaluxe_orders', orderId, 'Order');
  const items = await loadOrderItems(client, order.id);
  const products = await loadProductsByIds(client, items.map((item) => item.product_id).filter((value): value is string => Boolean(value)));
  const countsMap = new Map<string, StockCounts>();
  const original = new Map<string, StockCounts>();
  for (const product of products.values()) {
    const counts = countsOf(product);
    original.set(product.id, counts);
    countsMap.set(product.id, { ...counts });
  }
  for (const item of items) {
    if (item.stock_state === 'none' || !item.product_id) continue;
    const product = products.get(item.product_id);
    if (!product) invalid('Order item ka product record nahi mila, stock update nahi ho sakta.');
    const current = countsMap.get(item.product_id) ?? countsOf(product);
    countsMap.set(item.product_id, transitionStock(current, item.stock_state, 'none', item.qty, product.title));
  }
  for (const [productId, counts] of countsMap.entries()) {
    const before = original.get(productId);
    if (before && countsChanged(before, counts)) await updateProductCounts(client, productId, counts);
  }
  const { data: mediaRows } = await client.from('ravaluxe_media').select('storage_path').eq('order_id', order.id);
  await removeStoragePaths(((mediaRows ?? []) as { storage_path: string | null }[]).map((row) => row.storage_path ?? '').filter(Boolean));
  await client.from('ravaluxe_media').delete().eq('order_id', order.id);
  const { error } = await client.from('ravaluxe_orders').delete().eq('id', order.id);
  if (error) fail(error);
  await logActivity('order_delete', 'order', order.id, `Order delete hua: ${order.order_no} — ${order.customer_name}`);
  return { message: 'Order delete ho gaya aur reserved stock wapas available ho gaya.' };
}

async function saveListingAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const productId = requiredUuid(payload.product_id, 'Product');
  await getRow<Product>(client, 'ravaluxe_products', productId, 'Product');
  const channel = enumValue(payload.channel, LISTING_CHANNELS, 'Channel') as ListingChannel;
  const status = enumValue(payload.status, LISTING_STATUSES, 'Listing status', 'needs_review');
  const { data: existingData, error: existingError } = await client
    .from('ravaluxe_channel_listings')
    .select('*')
    .eq('product_id', productId)
    .eq('channel', channel)
    .maybeSingle();
  if (existingError) fail(existingError);
  const existing = existingData as { id: string; published_at: string | null; woo_product_id: number | null; woo_status: string | null; last_synced_at: string | null } | null;
  const now = new Date().toISOString();
  const price = nullableNumeric(payload.price, 'Listing price', { max: 100000000 });
  const listingUrl = httpUrlOrNull(payload.listing_url, 'Listing URL');
  const row: Record<string, unknown> = {
    product_id: productId,
    channel,
    status,
    title: nullableText(payload.title, 500),
    description: nullableText(payload.description, 20000),
    caption: nullableText(payload.caption, 8000),
    price,
    media_notes: nullableText(payload.media_notes, 4000),
    listing_url: listingUrl,
    notes: nullableText(payload.notes, 3000),
    published_at: status === 'published' ? existing?.published_at ?? now : existing?.published_at ?? null,
    updated_at: now,
  };
  if (existing) {
    const { error } = await client.from('ravaluxe_channel_listings').update(row).eq('id', existing.id);
    if (error) fail(error);
    await logActivity('listing_update', 'listing', existing.id, `Listing update hui (${channel}).`);
    return { message: 'Listing save ho gayi.', data: { id: existing.id } };
  }
  const created = await insertAndGet<{ id: string }>(client, 'ravaluxe_channel_listings', row, 'Listing');
  await logActivity('listing_create', 'listing', created.id, `Nayi listing bani (${channel}).`);
  return { message: 'Listing save ho gayi.', data: { id: created.id } };
}

async function deleteListingAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Listing');
  const listing = await getRow<{ id: string; channel: string; product_id: string }>(client, 'ravaluxe_channel_listings', id, 'Listing');
  const { error } = await client.from('ravaluxe_channel_listings').delete().eq('id', id);
  if (error) fail(error);
  await logActivity('listing_delete', 'listing', id, `Listing delete hui (${listing.channel}).`);
  return { message: 'Listing delete ho gayi.' };
}

async function saveDraftAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const productId = requiredUuid(payload.product_id, 'Product');
  await getRow(client, 'ravaluxe_products', productId, 'Product');
  const channel = enumValue(payload.channel, DRAFT_CHANNELS, 'Draft channel');
  const { data: latest, error: latestError } = await client
    .from('ravaluxe_content_drafts')
    .select('version')
    .eq('product_id', productId)
    .eq('channel', channel)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestError) fail(latestError);
  const version = (typeof latest?.version === 'number' ? latest.version : 0) + 1;
  const row = {
    product_id: productId,
    channel,
    title: nullableText(payload.title, 500),
    description: nullableText(payload.description, 20000),
    seo_title: nullableText(payload.seo_title, 500),
    meta_description: nullableText(payload.meta_description, 1000),
    slug: nullableText(payload.slug, 300),
    keywords: nullableText(payload.keywords, 2000),
    alt_text: nullableText(payload.alt_text, 1000),
    caption: nullableText(payload.caption, 8000),
    video_script: nullableText(payload.video_script, 12000),
    ad_copy: nullableText(payload.ad_copy, 6000),
    hashtags: nullableText(payload.hashtags, 2000),
    missing_info: nullableText(payload.missing_info, 4000),
    source: payload.source === 'ai' ? 'ai' : 'manual',
    approved: false,
    version,
  };
  if (!Object.entries(row).some(([key, value]) => !['product_id', 'channel', 'source', 'approved', 'version'].includes(key) && value !== null)) {
    invalid('Draft mein kam az kam ek field likhein.');
  }
  const created = await insertAndGet<ContentDraft>(client, 'ravaluxe_content_drafts', row, 'Content draft');
  await logActivity('draft_save', 'product', productId, `${channel} manual draft v${version} save hua.`);
  return { message: `Draft version ${version} save ho gaya.`, data: { id: created.id, version } };
}

async function approveDraftAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Draft');
  const draft = await getRow<ContentDraft>(client, 'ravaluxe_content_drafts', id, 'Draft');
  const { error: clearError } = await client
    .from('ravaluxe_content_drafts')
    .update({ approved: false, updated_at: new Date().toISOString() })
    .eq('product_id', draft.product_id)
    .eq('channel', draft.channel)
    .neq('id', id);
  if (clearError) fail(clearError);
  const { error } = await client
    .from('ravaluxe_content_drafts')
    .update({ approved: true, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) fail(error);
  await logActivity('draft_approve', 'product', draft.product_id, `${draft.channel} draft v${draft.version} approve hua.`);
  return { message: `Draft v${draft.version} approve ho gaya.` };
}

async function deleteDraftAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Draft');
  const draft = await getRow<ContentDraft>(client, 'ravaluxe_content_drafts', id, 'Draft');
  const { error } = await client.from('ravaluxe_content_drafts').delete().eq('id', id);
  if (error) fail(error);
  await logActivity('draft_delete', 'product', draft.product_id, `${draft.channel} draft v${draft.version} delete hua.`);
  return { message: 'Draft delete ho gaya.' };
}

async function copyDraftToListingAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Draft');
  const draft = await getRow<ContentDraft>(client, 'ravaluxe_content_drafts', id, 'Draft');
  if (draft.channel === 'ads') invalid('Ads draft ko listing mein nahi bheja ja sakta; Ads tab mein use karein.');
  const product = await getRow<Product>(client, 'ravaluxe_products', draft.product_id, 'Product');
  const channel = draft.channel as ListingChannel;
  const { data: existingData, error: existingError } = await client
    .from('ravaluxe_channel_listings')
    .select('*')
    .eq('product_id', product.id)
    .eq('channel', channel)
    .maybeSingle();
  if (existingError) fail(existingError);
  const existing = existingData as { id: string; price: number | null; status: string; media_notes: string | null; listing_url: string | null; notes: string | null } | null;

  const { data: settings } = await client.from('ravaluxe_settings').select('*').eq('id', 1).maybeSingle();
  const { data: trips } = await client.from('ravaluxe_purchase_trips').select('*');
  const { data: items } = await client.from('ravaluxe_purchase_items').select('*').eq('product_id', product.id);
  const costInfo = getProductCostInfo(product, (trips ?? []) as PurchaseTrip[], (items ?? []) as PurchaseItem[]);
  const baseCost = costInfo.landed_cost > 0
    ? costInfo.landed_cost
    : product.purchase_price ?? product.supplier_quoted_price ?? 0;
  const defaultPrice = baseCost > 0
    ? suggestedPrice(baseCost, toNumber((settings as RavaluxeSettings | null)?.markup_percent ?? 40))
    : null;

  const title = draft.title || product.title;
  let caption = draft.caption || draft.ad_copy || null;
  if (channel !== 'woocommerce' && draft.hashtags) {
    caption = [caption, draft.hashtags].filter(Boolean).join('\n\n');
  }
  const description = channel === 'tiktok'
    ? draft.video_script || draft.description || null
    : draft.description || null;

  const now = new Date().toISOString();
  const row: Record<string, unknown> = {
    product_id: product.id,
    channel,
    title,
    description,
    caption,
    price: existing?.price ?? defaultPrice,
    status: existing ? existing.status : draft.approved ? 'approved' : 'needs_review',
    updated_at: now,
  };
  if (existing) {
    const { error } = await client.from('ravaluxe_channel_listings').update(row).eq('id', existing.id);
    if (error) fail(error);
    await logActivity('draft_to_listing', 'listing', existing.id, `${channel} draft content listing mein bheja gaya.`);
    return { message: 'Approved content listing mein copy ho gaya.', data: { id: existing.id } };
  }
  const created = await insertAndGet<{ id: string }>(client, 'ravaluxe_channel_listings', row, 'Listing');
  await logActivity('draft_to_listing', 'listing', created.id, `${channel} draft se nayi listing bani.`);
  return { message: 'Draft se listing bani. Review karke approve karein.', data: { id: created.id } };
}

async function saveMediaLinkAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const productId = uuidOrNull(payload.product_id, 'Product');
  const sourcingId = uuidOrNull(payload.sourcing_id, 'Sourcing entry');
  const orderId = uuidOrNull(payload.order_id, 'Order');
  if (!productId && !sourcingId && !orderId) invalid('Media kisi product, sourcing entry ya order se attach karein.');
  if (productId) await getRow(client, 'ravaluxe_products', productId, 'Product');
  if (sourcingId) await getRow(client, 'ravaluxe_sourcing_entries', sourcingId, 'Sourcing entry');
  if (orderId) await getRow(client, 'ravaluxe_orders', orderId, 'Order');
  const externalUrl = httpUrlOrNull(payload.external_url, 'Media URL');
  if (!externalUrl) invalid('Photo/video ka link likhein ya file upload karein.');
  const usage = enumValue(payload.usage, MEDIA_USAGES, 'Media usage', productId ? 'website_main' : 'other');
  const variant = enumValue(payload.variant, MEDIA_VARIANTS, 'Media variant', 'original');
  const row = {
    product_id: productId,
    sourcing_id: sourcingId,
    order_id: orderId,
    usage,
    variant,
    is_approved: boolValue(payload.is_approved),
    storage_path: null,
    external_url: externalUrl,
    file_name: nullableText(payload.file_name, 255),
    mime_type: null,
    size_bytes: null,
    notes: nullableText(payload.notes, 1000),
  };
  const created = await insertAndGet<{ id: string }>(client, 'ravaluxe_media', row, 'Media');
  await logActivity('media_link_add', 'media', created.id, `External media link add hua (${usage}).`);
  return { message: 'Media link add ho gaya.', data: { id: created.id } };
}

async function updateMediaAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Media');
  const media = await getRow<{ id: string; external_url: string | null; storage_path: string | null }>(client, 'ravaluxe_media', id, 'Media');
  const variant = enumValue(payload.variant, MEDIA_VARIANTS, 'Media variant', 'original');
  const isApproved = boolValue(payload.is_approved);
  const updateRow: Record<string, unknown> = {
    usage: enumValue(payload.usage, MEDIA_USAGES, 'Media usage', 'other'),
    variant: isApproved ? 'approved' : variant === 'approved' ? 'edited' : variant,
    is_approved: isApproved,
    notes: nullableText(payload.notes, 1000),
  };
  if (media.external_url) {
    updateRow.external_url = httpUrlOrNull(payload.external_url, 'Media URL') ?? media.external_url;
  }
  const { error } = await client.from('ravaluxe_media').update(updateRow).eq('id', id);
  if (error) fail(error);
  await logActivity('media_update', 'media', id, `Media update hui${isApproved ? ' aur approve hui' : ''}.`);
  return { message: isApproved ? 'Media approve ho gayi.' : 'Media update ho gayi.' };
}

async function deleteMediaAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Media');
  const media = await getRow<{ storage_path: string | null }>(client, 'ravaluxe_media', id, 'Media');
  if (media.storage_path) await removeStoragePaths([media.storage_path]);
  const { error } = await client.from('ravaluxe_media').delete().eq('id', id);
  if (error) fail(error);
  await logActivity('media_delete', 'media', id, 'Media delete hui.');
  return { message: 'Media delete ho gayi.' };
}

async function saveCampaignAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const id = uuidOrNull(payload.id, 'Campaign');
  const productId = uuidOrNull(payload.product_id, 'Product');
  if (productId) await getRow(client, 'ravaluxe_products', productId, 'Product');
  const row: Record<string, unknown> = {
    name: requiredText(payload.name, 'Campaign ka naam', 160),
    platform: enumValue(payload.platform, CAMPAIGN_PLATFORMS, 'Platform', 'meta'),
    product_id: productId,
    creative_notes: nullableText(payload.creative_notes, 3000),
    start_date: dateValue(payload.start_date, 'Start date', null),
    end_date: dateValue(payload.end_date, 'End date', null),
    budget: numeric(payload.budget, 'Budget', { max: 100000000, fallback: 0 }),
    actual_spend: numeric(payload.actual_spend, 'Actual spend', { max: 100000000, fallback: 0 }),
    inquiries: integer(payload.inquiries, 'Inquiries', { min: 0, max: 1000000, fallback: 0 }),
    notes: nullableText(payload.notes, 4000),
    updated_at: new Date().toISOString(),
  };
  if (id) {
    await getRow(client, 'ravaluxe_campaigns', id, 'Campaign');
    const { error } = await client.from('ravaluxe_campaigns').update(row).eq('id', id);
    if (error) fail(error);
    await logActivity('campaign_update', 'campaign', id, `Campaign update hua: ${row.name}`);
    return { message: 'Campaign update ho gaya.', data: { id } };
  }
  const created = await insertAndGet<{ id: string }>(client, 'ravaluxe_campaigns', row, 'Campaign');
  await logActivity('campaign_create', 'campaign', created.id, `Campaign add hua: ${row.name}`);
  return { message: 'Campaign save ho gaya.', data: { id: created.id } };
}

async function deleteCampaignAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Campaign');
  const campaign = await getRow<{ name: string }>(client, 'ravaluxe_campaigns', id, 'Campaign');
  const { error } = await client.from('ravaluxe_campaigns').delete().eq('id', id);
  if (error) fail(error);
  await logActivity('campaign_delete', 'campaign', id, `Campaign delete hua: ${campaign.name}`);
  return { message: 'Campaign delete ho gaya.' };
}

async function saveAllocationAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const campaignId = requiredUuid(payload.campaign_id, 'Campaign');
  const orderId = requiredUuid(payload.order_id, 'Order');
  await getRow(client, 'ravaluxe_campaigns', campaignId, 'Campaign');
  await getRow(client, 'ravaluxe_orders', orderId, 'Order');
  const amount = numeric(payload.amount, 'Ad cost amount', { max: 100000000 });
  const notes = nullableText(payload.notes, 1000);
  const { data: existing, error: existingError } = await client
    .from('ravaluxe_ad_allocations')
    .select('id')
    .eq('campaign_id', campaignId)
    .eq('order_id', orderId)
    .maybeSingle();
  if (existingError) fail(existingError);
  if (existing) {
    const { error } = await client.from('ravaluxe_ad_allocations').update({ amount, notes }).eq('id', (existing as { id: string }).id);
    if (error) fail(error);
    await logActivity('ad_allocation_update', 'order', orderId, `Order par ad cost Rs ${amount} update hua.`);
    return { message: 'Order par ad cost update ho gaya.', data: { id: (existing as { id: string }).id } };
  }
  const created = await insertAndGet<{ id: string }>(client, 'ravaluxe_ad_allocations', {
    campaign_id: campaignId,
    order_id: orderId,
    amount,
    notes,
  }, 'Ad allocation');
  await logActivity('ad_allocation_add', 'order', orderId, `Order par campaign ad cost Rs ${amount} assign hua.`);
  return { message: 'Ad cost order par assign ho gaya.', data: { id: created.id } };
}

async function deleteAllocationAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Ad allocation');
  const { error } = await client.from('ravaluxe_ad_allocations').delete().eq('id', id);
  if (error) fail(error);
  await logActivity('ad_allocation_delete', 'allocation', id, 'Order se ad cost allocation delete hui.');
  return { message: 'Ad cost allocation delete ho gayi.' };
}

async function saveReminderAction(payload: Payload): Promise<{ message: string; data: Record<string, unknown> }> {
  const client = getSupabaseAdmin();
  const id = uuidOrNull(payload.id, 'Reminder');
  const dueRaw = requiredText(payload.due_at, 'Reminder ka waqt', 60);
  const dueCandidate = pktDateTimeInputToIso(dueRaw);
  const dueDate = new Date(dueCandidate);
  if (Number.isNaN(dueDate.getTime())) invalid('Reminder ka date aur time sahi likhein.');
  const orderId = uuidOrNull(payload.related_order_id, 'Related order');
  const productId = uuidOrNull(payload.related_product_id, 'Related product');
  if (orderId) await getRow(client, 'ravaluxe_orders', orderId, 'Related order');
  if (productId) await getRow(client, 'ravaluxe_products', productId, 'Related product');
  const row: Record<string, unknown> = {
    title: requiredText(payload.title, 'Reminder ka naam', 300),
    category: enumValue(payload.category, REMINDER_CATEGORIES, 'Reminder category', 'other'),
    due_at: dueDate.toISOString(),
    notes: nullableText(payload.notes, 2000),
    related_order_id: orderId,
    related_product_id: productId,
  };
  if (id) {
    await getRow(client, 'ravaluxe_reminders', id, 'Reminder');
    const { error } = await client.from('ravaluxe_reminders').update(row).eq('id', id);
    if (error) fail(error);
    await logActivity('reminder_update', 'reminder', id, `Reminder update hua: ${row.title}`);
    return { message: 'Reminder update ho gaya.', data: { id } };
  }
  const created = await insertAndGet<{ id: string }>(client, 'ravaluxe_reminders', { ...row, status: 'pending' }, 'Reminder');
  await logActivity('reminder_create', 'reminder', created.id, `Reminder set hua: ${row.title}`);
  return { message: 'Reminder set ho gaya.', data: { id: created.id } };
}

async function setReminderStatusAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Reminder');
  const status = enumValue(payload.status, ['pending', 'done', 'cancelled'] as const, 'Reminder status');
  const reminder = await getRow<{ title: string }>(client, 'ravaluxe_reminders', id, 'Reminder');
  const { error } = await client
    .from('ravaluxe_reminders')
    .update({ status, completed_at: status === 'pending' ? null : new Date().toISOString() })
    .eq('id', id);
  if (error) fail(error);
  await logActivity('reminder_status', 'reminder', id, `Reminder "${reminder.title}" -> ${status}.`);
  return { message: status === 'done' ? 'Reminder done mark ho gaya.' : status === 'cancelled' ? 'Reminder cancel ho gaya.' : 'Reminder wapas pending ho gaya.' };
}

async function deleteReminderAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const id = requiredUuid(payload.id, 'Reminder');
  const { error } = await client.from('ravaluxe_reminders').delete().eq('id', id);
  if (error) fail(error);
  await logActivity('reminder_delete', 'reminder', id, 'Reminder delete hua.');
  return { message: 'Reminder delete ho gaya.' };
}

async function saveSettingsAction(payload: Payload): Promise<{ message: string }> {
  const client = getSupabaseAdmin();
  const row = {
    markup_percent: numeric(payload.markup_percent, 'Markup percent', { min: 0, max: 1000, fallback: 40 }),
    default_courier: nullableText(payload.default_courier, 120),
    packing_box: numeric(payload.packing_box, 'Box cost', { min: 0, max: 1000000, fallback: 70 }),
    packing_sticker: numeric(payload.packing_sticker, 'Sticker cost', { min: 0, max: 1000000, fallback: 20 }),
    packing_bag: numeric(payload.packing_bag, 'Bag cost', { min: 0, max: 1000000, fallback: 22 }),
    packing_bubble: numeric(payload.packing_bubble, 'Bubble wrap cost', { min: 0, max: 1000000, fallback: 10 }),
    packing_flyer: numeric(payload.packing_flyer, 'Flyer cost', { min: 0, max: 1000000, fallback: 10 }),
    packing_print: numeric(payload.packing_print, 'Print cost', { min: 0, max: 1000000, fallback: 5 }),
    packing_tape: numeric(payload.packing_tape, 'Tape cost', { min: 0, max: 1000000, fallback: 2 }),
    updated_at: new Date().toISOString(),
  };
  const { error } = await client.from('ravaluxe_settings').update(row).eq('id', 1);
  if (error) fail(error);
  await logActivity('settings_update', 'settings', null, 'Packing aur markup settings update huin.');
  return { message: 'Settings save ho gayin. Nayi settings sirf naye orders par apply hongi.' };
}

export async function executeRavaluxeAction(action: string, payload: Payload): Promise<ApiResult> {
  try {
    switch (action) {
      case 'save_settings':
        return { ok: true, ...(await saveSettingsAction(payload)) };
      case 'save_supplier':
        return { ok: true, ...(await saveSupplierAction(payload)) };
      case 'delete_supplier':
        return { ok: true, ...(await deleteSupplierAction(payload)) };
      case 'save_sourcing':
        return { ok: true, ...(await saveSourcingAction(payload)) };
      case 'delete_sourcing':
        return { ok: true, ...(await deleteSourcingAction(payload)) };
      case 'save_product':
        return { ok: true, ...(await saveProductAction(payload)) };
      case 'delete_product':
        return { ok: true, ...(await deleteProductAction(payload)) };
      case 'add_stock':
        return { ok: true, ...(await addStockAction(payload)) };
      case 'adjust_stock':
        return { ok: true, ...(await adjustStockAction(payload)) };
      case 'save_trip':
        return { ok: true, ...(await saveTripAction(payload)) };
      case 'delete_trip':
        return { ok: true, ...(await deleteTripAction(payload)) };
      case 'add_purchase_item':
        return { ok: true, ...(await addPurchaseItemAction(payload)) };
      case 'delete_purchase_item':
        return { ok: true, ...(await deletePurchaseItemAction(payload)) };
      case 'save_customer':
        return { ok: true, ...(await saveCustomerAction(payload)) };
      case 'delete_customer':
        return { ok: true, ...(await deleteCustomerAction(payload)) };
      case 'save_order':
        return { ok: true, ...(await saveOrderAction(payload)) };
      case 'update_order_status':
        return { ok: true, ...(await updateOrderStatusAction(payload)) };
      case 'delete_order':
        return { ok: true, ...(await deleteOrderAction(payload)) };
      case 'save_listing':
        return { ok: true, ...(await saveListingAction(payload)) };
      case 'delete_listing':
        return { ok: true, ...(await deleteListingAction(payload)) };
      case 'generate_content': {
        const result = await generateContentDrafts(payload);
        return {
          ok: true,
          message: result.drafts.length > 0
            ? `${result.drafts.length} channel ke liye AI draft ban gaye. Inko review karein; publish tab hi hoga jab aap approve karenge.`
            : 'AI draft nahi bana.',
          data: {
            channels: result.channels,
            missingInfo: result.missingInfo,
            draftIds: result.drafts.map((draft) => draft.id),
          },
        };
      }
      case 'save_draft':
        return { ok: true, ...(await saveDraftAction(payload)) };
      case 'approve_draft':
        return { ok: true, ...(await approveDraftAction(payload)) };
      case 'delete_draft':
        return { ok: true, ...(await deleteDraftAction(payload)) };
      case 'draft_to_listing':
        return { ok: true, ...(await copyDraftToListingAction(payload)) };
      case 'save_media_link':
        return { ok: true, ...(await saveMediaLinkAction(payload)) };
      case 'update_media':
        return { ok: true, ...(await updateMediaAction(payload)) };
      case 'delete_media':
        return { ok: true, ...(await deleteMediaAction(payload)) };
      case 'save_campaign':
        return { ok: true, ...(await saveCampaignAction(payload)) };
      case 'delete_campaign':
        return { ok: true, ...(await deleteCampaignAction(payload)) };
      case 'save_allocation':
        return { ok: true, ...(await saveAllocationAction(payload)) };
      case 'delete_allocation':
        return { ok: true, ...(await deleteAllocationAction(payload)) };
      case 'save_reminder':
        return { ok: true, ...(await saveReminderAction(payload)) };
      case 'set_reminder_status':
        return { ok: true, ...(await setReminderStatusAction(payload)) };
      case 'delete_reminder':
        return { ok: true, ...(await deleteReminderAction(payload)) };
      case 'restore_backup': {
        const result = await restoreRavaluxeBackup(payload);
        return {
          ok: true,
          message: 'Backup restore ho gaya. Ravaluxe ka purana data replace ho chuka hai.',
          data: { counts: result.counts },
        };
      }
      case 'woo_sync': {
        const result = await syncWooListing(payload);
        return { ok: true, message: result.message, data: { listingId: result.listingId } };
      }
      case 'woo_publish': {
        const result = await publishWooListing(payload);
        return { ok: true, message: result.message, data: { listingId: result.listingId } };
      }
      case 'generate_image': {
        const result = await generateOrEditProductImage(payload);
        return { ok: true, message: result.message, data: { mediaId: result.mediaId } };
      }
      case 'postex_options': {
        const result = await getPostExPickupOptions();
        return {
          ok: true,
          message: result.pickups.length > 0
            ? 'PostEx pickup addresses load ho gaye.'
            : 'PostEx account mein koi pickup address nahi mila.',
          data: result,
        };
      }
      case 'postex_book':
        return { ok: true, ...(await bookPostExOrder(payload)) };
      case 'postex_track':
        return { ok: true, ...(await trackPostExOrder(payload)) };
      default:
        return { ok: false, error: 'Ye Ravaluxe action maujood nahi hai.' };
    }
  } catch (error) {
    if (!(error instanceof RavaluxeValidationError) && !(error instanceof RavaluxeIntegrationError)) {
      console.error(`Ravaluxe action "${action}" failed:`, error instanceof Error ? error.message : 'unknown error');
    }
    const needsSetup = ravaluxeFriendlyError(error).includes('Supabase tables abhi nahi bani');
    return {
      ok: false,
      error: friendlyError(error),
      ...(needsSetup ? { needsSetup: true } : {}),
    };
  }
}
