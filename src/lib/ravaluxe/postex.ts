import { getSupabaseAdmin } from '@/lib/supabase';
import { normalizePhone, todayPkt } from './calculations';
import {
  RavaluxeIntegrationError,
  fail,
  logActivity,
} from './db';
import type { Order, OrderItem } from './types';

const DEFAULT_BASE_URL = 'https://api.postex.pk';
const API_PATH = '/services/integration/api/order';
const REQUEST_TIMEOUT_MS = 25000;

const TRANSACTION_STATUS_LABELS: Record<string, string> = {
  '0001': "At Merchant's Warehouse",
  '0002': 'Returned',
  '0003': 'At PostEx Warehouse',
  '0004': 'Package on Root (in transit)',
  '0005': 'Delivered',
  '0006': 'Returned',
  '0007': 'Returned',
  '0008': 'Delivery Under Review',
  '0013': 'Attempt Made',
};

type PostExConfig = { token: string; baseUrl: string };

export type PostExPickupOption = {
  addressCode: string;
  cityName: string;
  address: string;
};

export type PostExTrackingHistoryItem = {
  code: string;
  message: string;
  date: string;
};

export type PostExTrackingDetail = {
  label: string;
  value: string;
};

export type PostExTracking = {
  trackingNumber: string;
  status: string;
  statusCode: string;
  history: PostExTrackingHistoryItem[];
  details: PostExTrackingDetail[];
};

export type PostExTrackingResult = {
  orderId: string;
  orderNo: string;
  tracking: PostExTracking;
};

function resolvePostExConfig(): PostExConfig | null {
  const token = (process.env.POSTEX_API_TOKEN ?? '').trim();
  if (!token) return null;
  let baseUrl = (process.env.POSTEX_BASE_URL ?? '').trim() || DEFAULT_BASE_URL;
  baseUrl = baseUrl.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(baseUrl)) baseUrl = `https://${baseUrl}`;
  return { token, baseUrl };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function maybeJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed || !['{', '['].includes(trimmed[0])) return value;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return value;
  }
}

function readString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

function readDisplayValue(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    if (typeof value === 'boolean') return value ? 'Haan' : 'Nahi';
  }
  return '';
}

function cleanPostExMessage(text: string): string {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const firstUseful =
    lines.find(
      (line) =>
        line &&
        !/^at\s/i.test(line) &&
        !/^(java|javax|org|com|sun)\./i.test(line) &&
        !/^caused by:/i.test(line),
    ) ?? '';
  return firstUseful.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

function extractList(value: unknown, depth = 0): Record<string, unknown>[] {
  const candidate = maybeJson(value);
  if (Array.isArray(candidate)) return candidate.filter(isRecord);
  if (depth >= 2 || !isRecord(candidate)) return [];
  for (const key of ['cities', 'operationalCities', 'addresses', 'pickupAddresses', 'data', 'list', 'items', 'records', 'dist']) {
    if (key in candidate) {
      const found = extractList(candidate[key], depth + 1);
      if (found.length > 0) return found;
    }
  }
  return [];
}

function listFromEnvelope(payload: Record<string, unknown>): Record<string, unknown>[] {
  const fromDist = extractList(payload.dist);
  if (fromDist.length > 0) return fromDist;
  return extractList(payload);
}

function firstRecordFromEnvelope(payload: Record<string, unknown>): Record<string, unknown> | null {
  const dist = maybeJson(payload.dist);
  if (isRecord(dist)) return dist;
  if (Array.isArray(dist)) {
    const first = dist.find(isRecord);
    if (first) return first;
  }
  return null;
}

function normalizeStatusCode(value: string): string {
  const clean = value.trim();
  if (/^\d{1,4}$/.test(clean)) return clean.padStart(4, '0');
  return clean;
}

async function postexFetch(
  config: PostExConfig,
  method: 'GET' | 'POST',
  path: string,
  options: { params?: Record<string, string | undefined>; body?: Record<string, unknown> } = {},
): Promise<Record<string, unknown>> {
  let url: URL;
  try {
    url = new URL(`${config.baseUrl}${API_PATH}${path}`);
  } catch {
    throw new RavaluxeIntegrationError('POSTEX_BASE_URL sahi URL nahi hai.');
  }
  for (const [key, value] of Object.entries(options.params ?? {})) {
    if (typeof value === 'string' && value.trim()) url.searchParams.set(key, value.trim());
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        token: config.token,
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new RavaluxeIntegrationError(
      timedOut
        ? 'PostEx ne jawab dene mein waqt laga diya. Thori der baad try karein.'
        : 'PostEx se rabta nahi ho raha. Internet aur POSTEX_BASE_URL check karein.',
    );
  }

  const rawText = await response.text();
  let parsed: unknown = null;
  try {
    parsed = rawText ? JSON.parse(rawText) as unknown : null;
  } catch {
    parsed = null;
  }
  const record = isRecord(parsed) ? parsed : null;
  const statusCode = record ? readString(record, ['statusCode']) : '';
  const statusOk = !statusCode || statusCode === '200' || statusCode.toUpperCase() === 'SUCCESS';
  if (!response.ok || !statusOk) {
    const rawMessage = record
      ? cleanPostExMessage(readString(record, ['statusMessage', 'message']) || rawText)
      : cleanPostExMessage(rawText);
    const upstream = rawMessage.split(config.token).join('[hidden]');
    const authIssue =
      response.status === 401 ||
      response.status === 403 ||
      statusCode === '401' ||
      statusCode === '403' ||
      /token.*invalid|invalid.*token|impossible modulus/i.test(upstream);
    console.error(
      `Ravaluxe PostEx error (${method} ${path}, HTTP ${response.status}${statusCode ? `, statusCode ${statusCode}` : ''}):`,
      upstream || 'empty error response',
    );
    if (authIssue) {
      throw new RavaluxeIntegrationError('PostEx token galat ya invalid hai. POSTEX_API_TOKEN server settings check karein.');
    }
    throw new RavaluxeIntegrationError(
      `PostEx request reject ho gayi${upstream ? `: ${upstream}` : ` (HTTP ${response.status})`}.`,
    );
  }
  if (!record) {
    throw new RavaluxeIntegrationError('PostEx se ghalat jawab aaya. Dobara try karein.');
  }
  return record;
}

function mapPickupOptions(payload: Record<string, unknown>): PostExPickupOption[] {
  const records = listFromEnvelope(payload);
  const options: PostExPickupOption[] = [];
  const seen = new Set<string>();
  for (const record of records) {
    const typeIdRaw = record.addressTypeId ?? record.addressTypeID;
    if (typeof typeIdRaw === 'number' && typeIdRaw !== 2) continue;
    if (typeof typeIdRaw === 'string') {
      const lowered = typeIdRaw.trim().toLowerCase();
      if (lowered === '1' || lowered === 'return') continue;
    }
    const addressCode = readString(record, ['addressCode', 'pickupAddressCode', 'code', 'merchantAddressCode']);
    if (!addressCode || seen.has(addressCode)) continue;
    seen.add(addressCode);
    options.push({
      addressCode,
      cityName: readString(record, ['cityName', 'city']),
      address: readString(record, ['address', 'pickupAddress', 'addressLine']),
    });
  }
  return options;
}

async function listPickupOptions(config: PostExConfig): Promise<PostExPickupOption[]> {
  const payload = await postexFetch(config, 'GET', '/v1/get-merchant-address');
  return mapPickupOptions(payload);
}

async function listDeliveryCities(config: PostExConfig): Promise<string[]> {
  const payload = await postexFetch(config, 'GET', '/v2/get-operational-city', {
    params: { operationalCityType: 'delivery' },
  });
  const names = listFromEnvelope(payload)
    .map((record) => readString(record, ['operationalCityName', 'cityName', 'name']))
    .filter(Boolean);
  return Array.from(new Set(names));
}

function normalizeCity(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export async function getPostExStatus(): Promise<{
  configured: boolean;
  connected: boolean;
  message: string;
}> {
  const config = resolvePostExConfig();
  if (!config) {
    return {
      configured: false,
      connected: false,
      message: 'PostEx official API connected nahi hai. POSTEX_API_TOKEN server env mein add karein; tab tak manual booking/tracking workflow use karein.',
    };
  }
  try {
    const pickups = await listPickupOptions(config);
    const envCode = (process.env.POSTEX_PICKUP_ADDRESS_CODE ?? '').trim();
    let message = `PostEx official API connected hai. ${pickups.length} pickup address mile.`;
    if (envCode) {
      const matched = pickups.some((pickup) => pickup.addressCode === envCode);
      message += matched
        ? ' Default pickup address code account mein maujood hai.'
        : ' POSTEX_PICKUP_ADDRESS_CODE account ki list mein nahi mila; booking modal mein sahi pickup chunein.';
    } else if (pickups.length === 0) {
      message += ' PostEx account mein pickup address add karein, phir booking possible hogi.';
    } else {
      message += ' Booking modal mein pickup address chuna jayega.';
    }
    return { configured: true, connected: true, message };
  } catch (error) {
    return {
      configured: true,
      connected: false,
      message: error instanceof Error ? error.message : 'PostEx connection check nahi ho saka.',
    };
  }
}

export async function getPostExPickupOptions(): Promise<{
  pickups: PostExPickupOption[];
  defaultPickupCode: string | null;
}> {
  const config = resolvePostExConfig();
  if (!config) {
    throw new RavaluxeIntegrationError(
      'PostEx connected nahi hai. Server par POSTEX_API_TOKEN set karein ya manual PostEx portal use karein.',
    );
  }
  const pickups = await listPickupOptions(config);
  const envCode = (process.env.POSTEX_PICKUP_ADDRESS_CODE ?? '').trim();
  let defaultPickupCode: string | null = null;
  if (envCode && pickups.some((pickup) => pickup.addressCode === envCode)) {
    defaultPickupCode = envCode;
  } else if (pickups.length === 1) {
    defaultPickupCode = pickups[0].addressCode;
  }
  return { pickups, defaultPickupCode };
}

export async function bookPostExOrder(payload: Record<string, unknown>): Promise<{
  message: string;
  data: {
    orderId: string;
    trackingNumber: string;
    orderStatus: string;
    orderDate: string;
    pickupAddressCode: string;
  };
}> {
  if (payload.confirm !== true) {
    throw new RavaluxeIntegrationError('PostEx booking se pehle confirmation zaroori hai.');
  }
  const config = resolvePostExConfig();
  if (!config) {
    throw new RavaluxeIntegrationError(
      'PostEx connected nahi hai. Server par POSTEX_API_TOKEN set karein ya manual PostEx portal use karein.',
    );
  }
  const orderId = typeof payload.order_id === 'string' ? payload.order_id.trim() : '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    throw new RavaluxeIntegrationError('Order sahi nahi hai.');
  }

  const admin = getSupabaseAdmin();
  const { data: orderData, error: orderError } = await admin
    .from('ravaluxe_orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle();
  if (orderError) fail(orderError);
  if (!orderData) throw new RavaluxeIntegrationError('Order nahi mila.');
  const order = orderData as Order;

  if (order.tracking_number && order.tracking_number.trim()) {
    throw new RavaluxeIntegrationError(
      `Is order par pehle se tracking number (${order.tracking_number}) hai. Duplicate PostEx booking nahi hogi.`,
    );
  }
  if (['cancelled', 'returned', 'delivered', 'return_initiated', 'delivery_failed'].includes(order.status)) {
    throw new RavaluxeIntegrationError('Closed ya failed delivery order ko naya PostEx shipment bana kar book nahi kiya ja sakta.');
  }

  const { data: itemData, error: itemsError } = await admin
    .from('ravaluxe_order_items')
    .select('*')
    .eq('order_id', orderId);
  if (itemsError) fail(itemsError);
  const items = (itemData ?? []) as OrderItem[];
  if (items.length === 0) {
    throw new RavaluxeIntegrationError('Order mein items nahi hain. Pehle order edit karke watch items add karein.');
  }
  const pieces = items.reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.qty) || 0)), 0);
  if (pieces <= 0) {
    throw new RavaluxeIntegrationError('Order items ki quantity sahi nahi hai. Pehle order edit karein.');
  }
  if (pieces > 10000) {
    throw new RavaluxeIntegrationError('Order mein pieces ki tadaad bohat zyada hai.');
  }

  const customerName = (order.customer_name ?? '').trim();
  if (!customerName) throw new RavaluxeIntegrationError('Customer ka naam missing hai. Order edit karein.');
  const customerPhone = normalizePhone(order.customer_phone ?? '');
  if (!/^03\d{9}$/.test(customerPhone)) {
    throw new RavaluxeIntegrationError('PostEx ke liye customer phone 03xxxxxxxxx format mein hona chahiye. Order edit karke phone theek karein.');
  }
  const cityName = (order.customer_city ?? '').trim();
  if (!cityName) {
    throw new RavaluxeIntegrationError('Customer ki city missing hai. PostEx booking se pehle order edit karein.');
  }
  const deliveryAddress = (order.customer_address ?? '').trim();
  if (!deliveryAddress) {
    throw new RavaluxeIntegrationError('Customer ka delivery address missing hai. PostEx booking se pehle order edit karein.');
  }
  const codRaw = Number(order.cod_amount);
  if (!Number.isFinite(codRaw) || codRaw < 0) {
    throw new RavaluxeIntegrationError('Order ka COD amount sahi nahi hai. Order edit karein.');
  }
  const codAmount = Math.round(codRaw * 100) / 100;

  const pickupAddressCode = (
    typeof payload.pickup_address_code === 'string' && payload.pickup_address_code.trim()
      ? payload.pickup_address_code.trim()
      : (process.env.POSTEX_PICKUP_ADDRESS_CODE ?? '').trim()
  ).slice(0, 100);
  if (!pickupAddressCode) {
    throw new RavaluxeIntegrationError('Pickup address code chunein ya server par POSTEX_PICKUP_ADDRESS_CODE set karein.');
  }

  const [pickups, deliveryCities] = await Promise.all([
    listPickupOptions(config),
    listDeliveryCities(config),
  ]);
  const pickup = pickups.find((option) => option.addressCode === pickupAddressCode);
  if (!pickup) {
    throw new RavaluxeIntegrationError(
      'Chuna hua pickup address PostEx account mein nahi mila. Pickup address check karein ya PostEx portal par add karein.',
    );
  }
  if (deliveryCities.length === 0) {
    throw new RavaluxeIntegrationError('PostEx ki operational delivery cities list nahi mili. Thori der baad try karein.');
  }
  const canonicalCity = deliveryCities.find((city) => normalizeCity(city) === normalizeCity(cityName));
  if (!canonicalCity) {
    throw new RavaluxeIntegrationError(
      `PostEx is city par delivery nahi karta ya city ka naam alag hai: "${cityName}". Order edit karke PostEx wali city chunein.`,
    );
  }

  const orderDetail = items
    .map((item) => `${item.title} x${item.qty}${item.sku ? ` (${item.sku})` : ''}`)
    .join('; ')
    .slice(0, 1000);

  const response = await postexFetch(config, 'POST', '/v3/create-order', {
    body: {
      cityName: canonicalCity,
      customerName,
      customerPhone,
      deliveryAddress,
      invoiceDivision: 1,
      invoicePayment: String(codAmount),
      items: pieces,
      orderDetail,
      orderRefNumber: order.order_no,
      orderType: 'Normal',
      transactionNotes: '',
      pickupAddressCode: pickup.addressCode,
    },
  });

  const dist = firstRecordFromEnvelope(response);
  const trackingNumber = dist
    ? readString(dist, ['trackingNumber', 'trackingNo', 'tracking_number'])
    : '';
  if (!trackingNumber) {
    await logActivity(
      'postex_book_unknown',
      'order',
      order.id,
      `PostEx create-order response mein tracking number nahi mila (${order.order_no}). Portal check karein; duplicate retry na karein.`,
    );
    throw new RavaluxeIntegrationError(
      'PostEx ne booking response mein tracking number nahi diya. Booking ho bhi sakti hai, is liye dobara book karne se pehle PostEx portal check karein.',
    );
  }

  const orderStatus = (dist && readString(dist, ['orderStatus', 'status'])) || 'UnBooked';
  const rawOrderDate = dist ? readString(dist, ['orderDate', 'bookingDate']) : '';
  const orderDate = /^\d{4}-\d{2}-\d{2}/.test(rawOrderDate) ? rawOrderDate.slice(0, 10) : todayPkt();
  const nextPickupStatus: Order['pickup_status'] =
    order.pickup_status === 'not_booked' || order.pickup_status === 'booking_pending' || !order.pickup_status
      ? 'booked'
      : order.pickup_status;
  const now = new Date().toISOString();

  const { error: updateError } = await admin
    .from('ravaluxe_orders')
    .update({
      courier_name: 'PostEx',
      tracking_number: trackingNumber,
      booking_date: orderDate,
      pickup_status: nextPickupStatus,
      updated_at: now,
    })
    .eq('id', order.id);
  if (updateError) fail(updateError);

  const { error: historyError } = await admin.from('ravaluxe_order_status_history').insert({
    order_id: order.id,
    status: order.status,
    note: `PostEx booking ho gayi. Tracking: ${trackingNumber}.`,
  });
  if (historyError) {
    console.error('Ravaluxe PostEx booking history insert failed:', historyError.message);
  }

  const message = `PostEx booking ho gayi. Tracking number: ${trackingNumber}. Order mein save ho gaya.`;
  await logActivity('postex_book', 'order', order.id, `${order.order_no} PostEx par book hua. Tracking: ${trackingNumber}.`);
  return {
    message,
    data: {
      orderId: order.id,
      trackingNumber,
      orderStatus,
      orderDate,
      pickupAddressCode: pickup.addressCode,
    },
  };
}

function extractTrackingRecord(payload: Record<string, unknown>, depth = 0): Record<string, unknown> | null {
  const dist = maybeJson(payload.dist);
  if (isRecord(dist)) {
    const looksLikeTracking = ['trackingNumber', 'trackingNo', 'transactionStatusHistory', 'transactionStatusMessage', 'transactionStatus', 'orderStatus'].some(
      (key) => key in dist,
    );
    if (looksLikeTracking) return dist;
    if (depth < 2) {
      for (const key of ['trackingResponse', 'tracking', 'orderTracking', 'order', 'data']) {
        const nested = maybeJson(dist[key]);
        if (isRecord(nested)) {
          const found = extractTrackingRecord({ dist: nested }, depth + 1);
          if (found) return found;
        }
      }
    }
    return dist;
  }
  if (Array.isArray(dist)) {
    for (const item of dist) {
      if (isRecord(item)) {
        const found = extractTrackingRecord({ dist: item }, depth + 1);
        if (found) return found;
      }
    }
  }
  return null;
}

function normalizeTrackingRecord(record: Record<string, unknown>, fallbackTracking: string): PostExTracking {
  const rawCode = readString(record, [
    'transactionStatusMessageCode',
    'transactionStatusCode',
    'statusCode',
    'transactionStatus',
  ]);
  const statusCode = rawCode ? normalizeStatusCode(rawCode) : '';
  let status = readString(record, [
    'transactionStatusMessage',
    'transactionStatus',
    'orderStatus',
    'statusMessage',
    'status',
  ]);
  if (TRANSACTION_STATUS_LABELS[statusCode] && (!status || /^\d+$/.test(status))) {
    status = TRANSACTION_STATUS_LABELS[statusCode];
  }
  if (!status && statusCode) status = TRANSACTION_STATUS_LABELS[statusCode] ?? statusCode;
  if (!status) status = 'PostEx status update';
  const trackingNumber = readString(record, ['trackingNumber', 'trackingNo']) || fallbackTracking;

  const history: PostExTrackingHistoryItem[] = [];
  const historyKeys = ['transactionStatusHistory', 'trackingHistory', 'statusHistory', 'history'];
  for (const key of historyKeys) {
    const candidate = maybeJson(record[key]);
    if (!Array.isArray(candidate)) continue;
    for (const entry of candidate) {
      if (!isRecord(entry)) continue;
      const rawEntryCode = readString(entry, ['transactionStatusMessageCode', 'statusCode', 'transactionStatusCode', 'code']);
      const message = readString(entry, ['transactionStatusMessage', 'message', 'statusMessage', 'statusDescription', 'status']);
      if (!rawEntryCode && !message) continue;
      const entryCode = rawEntryCode ? normalizeStatusCode(rawEntryCode) : '';
      history.push({
        code: entryCode,
        message: message || TRANSACTION_STATUS_LABELS[entryCode] || entryCode,
        date: readString(entry, ['transactionStatusDate', 'statusDate', 'createdDate', 'date', 'updatedDate', 'timestamp']),
      });
    }
    if (history.length > 0) break;
  }

  const detailFields: Array<{ label: string; keys: string[] }> = [
    { label: 'Customer', keys: ['customerName'] },
    { label: 'Phone', keys: ['customerPhone'] },
    { label: 'City', keys: ['cityName'] },
    { label: 'Delivery address', keys: ['deliveryAddress'] },
    { label: 'Order reference', keys: ['orderRefNumber'] },
    { label: 'COD amount', keys: ['invoicePayment'] },
    { label: 'PostEx fee', keys: ['transactionFee'] },
    { label: 'Tax', keys: ['transactionTax'] },
    { label: 'Order date', keys: ['orderDate'] },
    { label: 'Attempts', keys: ['attempts', 'attemptCount', 'deliveryAttempts'] },
  ];
  const details: PostExTrackingDetail[] = [];
  for (const field of detailFields) {
    const value = readDisplayValue(record, field.keys);
    if (value) details.push({ label: field.label, value });
  }

  return {
    trackingNumber,
    status,
    statusCode,
    history: history.slice(0, 60),
    details: details.slice(0, 20),
  };
}

export async function trackPostExOrder(payload: Record<string, unknown>): Promise<PostExTrackingResult & { message: string }> {
  const config = resolvePostExConfig();
  if (!config) {
    throw new RavaluxeIntegrationError(
      'PostEx connected nahi hai. Server par POSTEX_API_TOKEN set karein ya manual PostEx portal use karein.',
    );
  }
  const orderId = typeof payload.order_id === 'string' ? payload.order_id.trim() : '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    throw new RavaluxeIntegrationError('Order sahi nahi hai.');
  }
  const admin = getSupabaseAdmin();
  const { data: orderData, error } = await admin
    .from('ravaluxe_orders')
    .select('id, order_no, tracking_number')
    .eq('id', orderId)
    .maybeSingle();
  if (error) fail(error);
  if (!orderData) throw new RavaluxeIntegrationError('Order nahi mila.');
  const order = orderData as Pick<Order, 'id' | 'order_no' | 'tracking_number'>;
  const trackingNumber = (order.tracking_number ?? '').trim();
  if (!trackingNumber) {
    throw new RavaluxeIntegrationError('Is order par tracking number nahi hai. Pehle PostEx booking karein ya manually tracking add karein.');
  }
  if (!/^[A-Za-z0-9-]{4,60}$/.test(trackingNumber)) {
    throw new RavaluxeIntegrationError('Order ka tracking number sahi format mein nahi hai.');
  }

  const response = await postexFetch(config, 'GET', `/v1/track-order/${encodeURIComponent(trackingNumber)}`);
  const record = extractTrackingRecord(response);
  if (!record) {
    throw new RavaluxeIntegrationError('PostEx tracking response mein parcel record nahi mila. Baad mein try karein.');
  }
  const tracking = normalizeTrackingRecord(record, trackingNumber);
  return {
    message: 'PostEx tracking details mil gayin. Ye read-only check hai; order status khud nahi badlega.',
    orderId: order.id,
    orderNo: order.order_no,
    tracking,
  };
}

export type PostExShipmentInput = {
  customerName: string;
  customerPhone: string;
  cityName: string;
  deliveryAddress: string;
  codAmount: number;
  pieces: number;
  orderDetail: string;
  orderRefNumber: string;
  pickupAddressCode?: string;
};

export type PostExShipmentResult = {
  message: string;
  data: {
    trackingNumber: string;
    orderStatus: string;
    orderDate: string;
    pickupAddressCode: string;
    cityName: string;
    orderRefNumber: string;
  };
};

async function resolvePickupForConfig(
  config: PostExConfig,
  requestedCode: string | undefined,
): Promise<PostExPickupOption> {
  const pickups = await listPickupOptions(config);
  if (pickups.length === 0) {
    throw new RavaluxeIntegrationError('PostEx account mein pickup address add karein, phir booking possible hogi.');
  }
  const envCode = (process.env.POSTEX_PICKUP_ADDRESS_CODE ?? '').trim();
  const wanted = (requestedCode ?? '').trim() || envCode;
  if (wanted) {
    const match = pickups.find((option) => option.addressCode === wanted);
    if (!match) {
      throw new RavaluxeIntegrationError(
        'Chuna hua pickup address PostEx account mein nahi mila. Pickup address check karein ya PostEx portal par add karein.',
      );
    }
    return match;
  }
  if (pickups.length === 1) return pickups[0];
  const options = pickups.map((pickup) => `${pickup.addressCode} (${pickup.cityName || 'pickup'})`).join(', ');
  throw new RavaluxeIntegrationError(
    `PostEx account mein multiple pickup addresses hain (${options}). Pickup address code batayein ya server par POSTEX_PICKUP_ADDRESS_CODE set karein.`,
  );
}

export async function createPostExShipment(input: PostExShipmentInput): Promise<PostExShipmentResult> {
  const config = resolvePostExConfig();
  if (!config) {
    throw new RavaluxeIntegrationError(
      'PostEx connected nahi hai. Server par POSTEX_API_TOKEN set karein ya manual PostEx portal use karein.',
    );
  }

  const customerName = input.customerName.trim();
  if (!customerName) throw new RavaluxeIntegrationError('Customer ka naam missing hai.');
  const customerPhone = normalizePhone(input.customerPhone);
  if (!/^03\d{9}$/.test(customerPhone)) {
    throw new RavaluxeIntegrationError('PostEx ke liye customer phone 03xxxxxxxxx format mein hona chahiye.');
  }
  const cityName = input.cityName.trim();
  if (!cityName) throw new RavaluxeIntegrationError('Customer ki city missing hai.');
  const deliveryAddress = input.deliveryAddress.trim();
  if (!deliveryAddress) throw new RavaluxeIntegrationError('Customer ka delivery address missing hai.');
  const codRaw = Number(input.codAmount);
  if (!Number.isFinite(codRaw) || codRaw < 0) throw new RavaluxeIntegrationError('COD amount sahi nahi hai.');
  const codAmount = Math.round(codRaw * 100) / 100;
  const piecesRaw = Math.floor(Number(input.pieces ?? 1));
  if (!Number.isFinite(piecesRaw) || piecesRaw <= 0) {
    throw new RavaluxeIntegrationError('Pieces ki tadaad 1 ya us se zyada honi chahiye.');
  }
  if (piecesRaw > 10000) throw new RavaluxeIntegrationError('Pieces ki tadaad bohat zyada hai.');
  const orderDetail = (input.orderDetail || 'Order').trim().slice(0, 1000);
  const orderRefNumber = input.orderRefNumber.trim() || `AASHI-${Date.now()}`;
  if (orderRefNumber.length > 100) throw new RavaluxeIntegrationError('Order reference bohat lamba hai.');

  const [pickup, deliveryCities] = await Promise.all([
    resolvePickupForConfig(config, input.pickupAddressCode),
    listDeliveryCities(config),
  ]);
  if (deliveryCities.length === 0) {
    throw new RavaluxeIntegrationError('PostEx ki operational delivery cities list nahi mili. Thori der baad try karein.');
  }
  const canonicalCity = deliveryCities.find((city) => normalizeCity(city) === normalizeCity(cityName));
  if (!canonicalCity) {
    throw new RavaluxeIntegrationError(
      `PostEx is city par delivery nahi karta ya city ka naam alag hai: "${cityName}". Sahi city ka naam batayein.`,
    );
  }

  const response = await postexFetch(config, 'POST', '/v3/create-order', {
    body: {
      cityName: canonicalCity,
      customerName,
      customerPhone,
      deliveryAddress,
      invoiceDivision: 1,
      invoicePayment: String(codAmount),
      items: piecesRaw,
      orderDetail,
      orderRefNumber,
      orderType: 'Normal',
      transactionNotes: '',
      pickupAddressCode: pickup.addressCode,
    },
  });

  const dist = firstRecordFromEnvelope(response);
  const trackingNumber = dist ? readString(dist, ['trackingNumber', 'trackingNo', 'tracking_number']) : '';
  if (!trackingNumber) {
    throw new RavaluxeIntegrationError(
      'PostEx ne booking response mein tracking number nahi diya. Booking ho bhi sakti hai, is liye dobara book karne se pehle PostEx portal check karein.',
    );
  }
  const orderStatus = (dist && readString(dist, ['orderStatus', 'status'])) || 'UnBooked';
  const rawOrderDate = dist ? readString(dist, ['orderDate', 'bookingDate']) : '';
  const orderDate = /^\d{4}-\d{2}-\d{2}/.test(rawOrderDate) ? rawOrderDate.slice(0, 10) : todayPkt();

  return {
    message: `PostEx booking ho gayi. Tracking number: ${trackingNumber}.`,
    data: {
      trackingNumber,
      orderStatus,
      orderDate,
      pickupAddressCode: pickup.addressCode,
      cityName: canonicalCity,
      orderRefNumber,
    },
  };
}

export async function trackPostExByNumber(
  trackingInput: string,
): Promise<PostExTracking & { message: string }> {
  const config = resolvePostExConfig();
  if (!config) {
    throw new RavaluxeIntegrationError(
      'PostEx connected nahi hai. Server par POSTEX_API_TOKEN set karein ya manual PostEx portal use karein.',
    );
  }
  const trackingNumber = trackingInput.trim();
  if (!trackingNumber) throw new RavaluxeIntegrationError('Tracking number required hai.');
  if (!/^[A-Za-z0-9-]{4,60}$/.test(trackingNumber)) {
    throw new RavaluxeIntegrationError('Tracking number sahi format mein nahi hai.');
  }
  const response = await postexFetch(config, 'GET', `/v1/track-order/${encodeURIComponent(trackingNumber)}`);
  const record = extractTrackingRecord(response);
  if (!record) {
    throw new RavaluxeIntegrationError('PostEx tracking response mein parcel record nahi mila. Baad mein try karein.');
  }
  const tracking = normalizeTrackingRecord(record, trackingNumber);
  return {
    ...tracking,
    message: 'PostEx tracking details mil gayin. Ye read-only check hai; order status khud nahi badlega.',
  };
}
