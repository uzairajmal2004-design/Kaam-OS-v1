import {
  MEMORY_DB_ERROR,
  MEMORY_SETUP_ERROR,
  SetupRequiredError,
  addReminder,
  formatPktDateTime,
  parsePktDateTime,
  reminderSummary,
} from '@/lib/memory';
import { normalizePhone } from '@/lib/ravaluxe/calculations';
import {
  createPostExShipment,
  getPostExStatus,
  trackPostExByNumber,
} from '@/lib/ravaluxe/postex';
import {
  SHEET_WRITE_SETUP_MESSAGE,
  addSheetFollowup,
  appendSheetOrder,
  isSheetWriteConfigured,
  orderToView,
  resolveSheetOrder,
  searchSheetOrders,
  updateSheetOrderFields,
  type SheetOrder,
  type SheetOrderInput,
  type SheetOrderUpdateFields,
} from './google-sheets';

function hasArg(args: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(args, key);
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
}

function textArg(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  return typeof value === 'string' ? value.trim() : '';
}

function looseText(value: unknown): string | null {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/,/g, '').trim();
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : null;
  }
  return null;
}

function messageFromError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function normalizeOrderStatus(value: string): string {
  const raw = value.trim();
  if (!raw) return '';
  const normalized = raw.toLowerCase().replace(/[^a-z]/g, '');
  if (!normalized) return raw.toUpperCase();
  if (normalized.includes('undeliv') || normalized === 'pending' || normalized === 'rto') {
    return 'UNDELIVED';
  }
  if (normalized.includes('deliver')) return 'DELIVERED';
  if (normalized.includes('return')) return 'RETURNED';
  if (normalized.includes('cancel')) return 'CANCELLED';
  return raw.toUpperCase();
}

function normalizePhoneInput(value: string): string {
  return normalizePhone(value);
}

function isValidPakPhone(phone: string): boolean {
  return /^03\d{9}$/.test(phone);
}

export async function searchSheetOrdersTool(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const query = textArg(args, 'query');
  const status = textArg(args, 'status');
  const limitRaw = parseNumber(args.limit);
  const limit = limitRaw !== null && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 30) : 8;
  try {
    return (await searchSheetOrders({ query, status, limit })) as unknown as Record<string, unknown>;
  } catch (error) {
    return {
      ok: false,
      error: messageFromError(error, 'Google Sheet orders read nahi ho sake.'),
    };
  }
}

export async function addSheetOrderTool(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isSheetWriteConfigured()) {
    return { ok: false, needs_setup: true, error: SHEET_WRITE_SETUP_MESSAGE };
  }

  const customer = textArg(args, 'customer');
  const product = textArg(args, 'product');
  const phoneInput = textArg(args, 'phone');
  if (!customer) return { ok: false, error: 'Customer ka naam required hai.' };
  if (!product) return { ok: false, error: 'Product required hai.' };
  if (!phoneInput) return { ok: false, error: 'Customer ka phone required hai.' };
  const phone = normalizePhoneInput(phoneInput);
  if (!isValidPakPhone(phone)) {
    return { ok: false, error: 'Phone 03xxxxxxxxx format mein hona chahiye.' };
  }
  if (isBlank(args.price)) return { ok: false, error: 'Sale price / COD required hai.' };
  const price = parseNumber(args.price);
  if (price === null || price < 0) {
    return { ok: false, error: 'Sale price / COD valid number hona chahiye.' };
  }

  const delivery = isBlank(args.delivery) ? 0 : parseNumber(args.delivery);
  if (delivery === null || delivery < 0) {
    return { ok: false, error: 'Delivery charges valid number hona chahiye.' };
  }
  const extra = isBlank(args.extra) ? 0 : parseNumber(args.extra);
  if (extra === null || extra < 0) {
    return { ok: false, error: 'Extra deduction valid number hona chahiye.' };
  }
  let cost: number | undefined;
  if (!isBlank(args.cost)) {
    const parsedCost = parseNumber(args.cost);
    if (parsedCost === null || parsedCost < 0) {
      return { ok: false, error: 'Cost valid number hona chahiye.' };
    }
    cost = parsedCost;
  }

  const status = textArg(args, 'status');
  const payload: SheetOrderInput = {
    customer,
    product,
    phone,
    price,
    delivery,
    extra,
    status: status ? normalizeOrderStatus(status) : undefined,
    note: textArg(args, 'note') || undefined,
    tracking: textArg(args, 'tracking') || undefined,
    cost,
    aashi_note: textArg(args, 'aashi_note') || undefined,
    city: textArg(args, 'city') || undefined,
    address: textArg(args, 'address') || undefined,
  };

  const result = await appendSheetOrder(payload);
  if (!result.ok) return result;
  return {
    ...result,
    message: `Order Google Sheet mein add ho gaya (row ${String(result.row ?? '')}).`,
  };
}

export async function updateSheetOrderTool(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isSheetWriteConfigured()) {
    return { ok: false, needs_setup: true, error: SHEET_WRITE_SETUP_MESSAGE };
  }
  const ref = textArg(args, 'order');
  if (!ref) return { ok: false, error: 'Order ka row, tracking, customer ya phone batayein.' };

  let resolved: Awaited<ReturnType<typeof resolveSheetOrder>>;
  try {
    resolved = await resolveSheetOrder(ref);
  } catch (error) {
    return { ok: false, error: messageFromError(error, 'Google Sheet read nahi ho saka.') };
  }
  if (!resolved.ok) return resolved;

  const fields: Record<string, string | number> = {};
  const requiredText: Array<[keyof SheetOrderUpdateFields, string]> = [
    ['customer', 'Customer name'],
    ['product', 'Product'],
  ];
  for (const [key, label] of requiredText) {
    if (!hasArg(args, key)) continue;
    const value = looseText(args[key]);
    if (value === null || !value) {
      return { ok: false, error: `${label} khali nahi ho sakta.` };
    }
    fields[key] = value;
  }

  if (hasArg(args, 'phone')) {
    const phoneValue = looseText(args.phone);
    const normalizedPhone = phoneValue ? normalizePhoneInput(phoneValue) : '';
    if (!isValidPakPhone(normalizedPhone)) {
      return { ok: false, error: 'Phone 03xxxxxxxxx format mein hona chahiye.' };
    }
    fields.phone = normalizedPhone;
  }

  if (hasArg(args, 'status')) {
    const statusValue = looseText(args.status);
    const normalizedStatus = statusValue ? normalizeOrderStatus(statusValue) : '';
    if (!normalizedStatus) return { ok: false, error: 'Status khali nahi ho sakta.' };
    fields.status = normalizedStatus;
  }

  const numericFields: Array<[keyof SheetOrderUpdateFields, string]> = [
    ['price', 'Sale price'],
    ['delivery', 'Delivery charges'],
    ['extra', 'Extra deduction'],
    ['cost', 'Cost'],
  ];
  for (const [key, label] of numericFields) {
    if (!hasArg(args, key)) continue;
    const parsed = parseNumber(args[key]);
    if (parsed === null || parsed < 0) {
      return { ok: false, error: `${label} valid number hona chahiye.` };
    }
    fields[key] = parsed;
  }

  const optionalText: Array<[keyof SheetOrderUpdateFields, string]> = [
    ['note', 'Note'],
    ['tracking', 'Tracking number'],
    ['aashi_note', 'Aashi note'],
    ['city', 'City'],
    ['address', 'Address'],
  ];
  for (const [key, label] of optionalText) {
    if (!hasArg(args, key)) continue;
    const value = looseText(args[key]);
    if (value === null) return { ok: false, error: `${label} text hona chahiye.` };
    fields[key] = value;
  }

  if (Object.keys(fields).length === 0) {
    return {
      ok: false,
      error: 'Update ke liye kam az kam ek field dein (status, tracking, note, city, address waghera).',
    };
  }

  const result = await updateSheetOrderFields(resolved.order.row, fields as SheetOrderUpdateFields);
  if (!result.ok) return result;

  return {
    ok: true,
    message: `Google Sheet row ${resolved.order.row} update ho gaya.`,
    row: resolved.order.row,
    updated_fields: Array.isArray(result.updated_fields) ? result.updated_fields : Object.keys(fields),
    order: { ...orderToView(resolved.order), ...fields },
  };
}

export async function addOrderFollowupTool(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const note = textArg(args, 'note');
  if (!note) return { ok: false, error: 'Follow-up ka note required hai.' };

  const ref = textArg(args, 'order');
  let customer = textArg(args, 'customer');
  let order: SheetOrder | null = null;

  if (ref) {
    try {
      const resolved = await resolveSheetOrder(ref);
      if (!resolved.ok) return resolved;
      order = resolved.order;
      if (order.customer) customer = order.customer;
    } catch (error) {
      return { ok: false, error: messageFromError(error, 'Google Sheet read nahi ho saka.') };
    }
  } else if (customer) {
    try {
      const resolved = await resolveSheetOrder(customer);
      if (resolved.ok) order = resolved.order;
    } catch {
      order = null;
    }
  }

  if (!customer.trim()) {
    return { ok: false, error: 'Customer ka naam ya order ka reference required hai.' };
  }

  let due: Date | null = null;
  const dueRaw = textArg(args, 'due_at') || textArg(args, 'dueAt');
  if (dueRaw) {
    due = parsePktDateTime(dueRaw);
    if (!due) {
      return {
        ok: false,
        error:
          'due_at theek nahi hai. ISO format mein +05:00 ke sath bhejein, jaise 2027-01-02T17:00:00+05:00.',
      };
    }
  } else {
    let hours = 24;
    if (!isBlank(args.hours_from_now)) {
      const parsedHours = parseNumber(args.hours_from_now);
      if (parsedHours === null || parsedHours <= 0) {
        return { ok: false, error: 'hours_from_now 0 se zyada valid number hona chahiye.' };
      }
      hours = parsedHours;
    }
    if (hours > 24 * 365) return { ok: false, error: 'hours_from_now bohat zyada hai.' };
    due = new Date(Date.now() + hours * 60 * 60 * 1000);
  }

  const now = Date.now();
  if (due.getTime() < now - 2 * 60 * 1000) {
    return {
      ok: false,
      error: `Follow-up ka waqt guzar chuka hai (${formatPktDateTime(due)} PKT). Naya waqt batayein.`,
    };
  }
  const finalDue = due.getTime() <= now ? new Date(now + 10000) : due;

  const title = `Order follow-up: ${customer}${order ? ` (Row ${order.row})` : ''} — ${note}`.slice(0, 300);
  const speechText = textArg(args, 'speech_text') || textArg(args, 'speechText') || null;

  let reminder;
  try {
    reminder = await addReminder({ title, dueAt: finalDue.toISOString(), speechText });
  } catch (error) {
    if (error instanceof SetupRequiredError) {
      return { ok: false, error: MEMORY_SETUP_ERROR, needs_setup: true };
    }
    if (error instanceof Error && error.name === 'ValidationError') {
      return { ok: false, error: error.message };
    }
    console.error(
      'Aashi order follow-up reminder failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return { ok: false, error: MEMORY_DB_ERROR };
  }

  const followupId = `FU-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const dueAtPkt = formatPktDateTime(finalDue);
  let sheetLogged = false;
  let sheetNeedsSetup = false;
  let sheetLogError = '';
  let sheetFollowupRow: number | null = null;
  try {
    const logResult = await addSheetFollowup({
      id: followupId,
      due_at: dueAtPkt,
      customer,
      order_row: order?.row,
      tracking: order?.tracking || undefined,
      note,
    });
    if (logResult.ok) {
      sheetLogged = true;
      if (typeof logResult.row === 'number') sheetFollowupRow = logResult.row;
    } else {
      sheetNeedsSetup = logResult.needs_setup === true;
      sheetLogError = logResult.error ?? 'Google Sheet follow-up log nahi hua.';
    }
  } catch (error) {
    sheetLogError = messageFromError(error, 'Google Sheet follow-up log nahi hua.');
  }

  return {
    ok: true,
    message: sheetLogged
      ? 'Follow-up reminder set ho gaya aur Google Sheet mein log bhi ho gaya.'
      : sheetNeedsSetup
        ? 'Reminder set ho gaya, lekin Google Sheet follow-up log ke liye write setup pending hai.'
        : 'Reminder set ho gaya, lekin Google Sheet mein follow-up log nahi ho saka.',
    reminder: reminderSummary(reminder),
    due_at: finalDue.toISOString(),
    due_at_pkt: dueAtPkt,
    sheet_logged: sheetLogged,
    sheet_needs_setup: sheetNeedsSetup,
    sheet_log_error: sheetLogError || undefined,
    sheet_followup_row: sheetFollowupRow,
    order: order ? orderToView(order) : undefined,
  };
}

export async function getPostExStatusTool(): Promise<Record<string, unknown>> {
  try {
    const status = await getPostExStatus();
    return { ok: true, ...status };
  } catch (error) {
    return { ok: false, error: messageFromError(error, 'PostEx status check nahi ho saka.') };
  }
}

export async function trackParcelTool(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  let trackingNumber =
    textArg(args, 'tracking_number') || textArg(args, 'tracking') || textArg(args, 'trackingNumber');
  const ref = textArg(args, 'order');
  let matchedOrder: SheetOrder | null = null;

  if (!trackingNumber && ref) {
    try {
      const resolved = await resolveSheetOrder(ref);
      if (!resolved.ok) return resolved;
      matchedOrder = resolved.order;
      trackingNumber = resolved.order.tracking;
    } catch (error) {
      return { ok: false, error: messageFromError(error, 'Google Sheet read nahi ho saka.') };
    }
    if (!trackingNumber) {
      return {
        ok: false,
        error: `Row ${matchedOrder.row} (${matchedOrder.customer}) par tracking number nahi hai.`,
      };
    }
  }

  if (!trackingNumber) {
    return { ok: false, error: 'Tracking number ya order reference batayein.' };
  }

  try {
    const tracking = await trackPostExByNumber(trackingNumber);
    return {
      ok: true,
      tracking_number: tracking.trackingNumber,
      status: tracking.status,
      status_code: tracking.statusCode,
      history: tracking.history.slice(0, 12),
      details: tracking.details,
      message: tracking.message,
      order: matchedOrder
        ? {
            row: matchedOrder.row,
            customer: matchedOrder.customer,
            sheet_status: matchedOrder.status,
            sheet_tracking: matchedOrder.tracking,
          }
        : undefined,
    };
  } catch (error) {
    return { ok: false, error: messageFromError(error, 'PostEx tracking check nahi ho saka.') };
  }
}

const BOOK_WORD_RE =
  /(postex|post\s*ex|book|booking|shipment|parcel|dispatch|کتاب|بک|پوسٹ|ایکس|شپمنٹ|پارسل)/i;
const QUESTION_RE = /(\?|؟|\bkya\b|\bconfirm\b|\bpakka\b|\byaqeen\b|کیا|تصدیق|پکا|یقین)/i;
const AFFIRMATIVE_RE =
  /(\bhaan?\b|\bhan\b|\bjee?\b|\bji\b|\byes\b|\byeah\b|\byep\b|\bbilkul\b|\btheek\b|\bthik\b|\bok(ay)?\b|\bconfirm\b|\bpakka\b|ہاں|جی|بلکل|بالکل|ٹھیک|پکا|یقین)/i;
const NEGATIVE_RE =
  /(\bnahi+n?\b|\bnahin\b|\bna\b|\bno\b|\bmat\b|\bcancel\b|\brehne\s+do\b|\bruko\b|نہیں|نہ|مت|کینسل|رہنے\s*دو)/i;

function hasBookingConfirmation(
  history: { role: 'user' | 'assistant'; content: string }[],
  order: SheetOrder,
  customerName: string,
): boolean {
  if (history.length < 2) return false;
  const last = history[history.length - 1];
  const previous = history[history.length - 2];
  if (last.role !== 'user' || previous.role !== 'assistant') return false;

  const question = previous.content;
  const answer = last.content;
  if (!BOOK_WORD_RE.test(question) || !QUESTION_RE.test(question)) return false;

  const questionLower = question.toLowerCase();
  const customerLower = customerName.trim().toLowerCase();
  const rowPattern = new RegExp(`(row\\s*#?\\s*${order.row}\\b|#${order.row}\\b|\\b${order.row}\\s*number\\b)`, 'i');
  const identityMentioned =
    Boolean(customerLower && questionLower.includes(customerLower)) ||
    (Boolean(order.tracking) && questionLower.includes(order.tracking.toLowerCase())) ||
    rowPattern.test(question);
  if (!identityMentioned) return false;

  if (NEGATIVE_RE.test(answer)) return false;
  const affirmative =
    AFFIRMATIVE_RE.test(answer) ||
    /(book\s*kar\s*do|book\s*kardo|book\s*kar\s*dein|ship\s*kar\s*do|bhej\s*do|bhej\s*dein|کر\s*دو|بک\s*کر\s*دو|بھیج\s*دو)/i.test(
      answer,
    );
  if (!affirmative) return false;
  if (QUESTION_RE.test(answer) && !AFFIRMATIVE_RE.test(answer)) return false;
  return true;
}

export async function bookPostexParcelTool(
  args: Record<string, unknown>,
  history: { role: 'user' | 'assistant'; content: string }[],
): Promise<Record<string, unknown>> {
  if (!isSheetWriteConfigured()) {
    return {
      ok: false,
      needs_setup: true,
      error: `PostEx booking se pehle Google Sheet write setup zaroori hai taa ke tracking number save ho sake. ${SHEET_WRITE_SETUP_MESSAGE}`,
    };
  }
  if (!(process.env.POSTEX_API_TOKEN ?? '').trim()) {
    return {
      ok: false,
      error: 'PostEx connected nahi hai. Server par POSTEX_API_TOKEN set hone tak booking nahi ho sakti.',
    };
  }

  const ref = textArg(args, 'order');
  if (!ref) {
    return {
      ok: false,
      error: 'Booking ke liye sheet order ka row, tracking, customer ya phone reference dein.',
    };
  }

  let resolved: Awaited<ReturnType<typeof resolveSheetOrder>>;
  try {
    resolved = await resolveSheetOrder(ref);
  } catch (error) {
    return { ok: false, error: messageFromError(error, 'Google Sheet read nahi ho saka.') };
  }
  if (!resolved.ok) return resolved;

  const order = resolved.order;
  if (order.tracking) {
    return {
      ok: false,
      error: `Row ${order.row} par pehle se tracking number (${order.tracking}) hai. Duplicate PostEx booking nahi hogi.`,
      order: orderToView(order),
    };
  }

  const statusLower = order.status.toLowerCase();
  const noteLower = order.note.toLowerCase();
  const isUndelivered = /undeliv|undeliver/.test(statusLower);
  const isDelivered = !isUndelivered && /deliver/.test(statusLower);
  const isReturned = /return/.test(noteLower) || /return/.test(statusLower);
  const isCancelled = /cancel/.test(noteLower) || /cancel/.test(statusLower);
  if (isDelivered || isReturned || isCancelled) {
    return {
      ok: false,
      error: `Row ${order.row} delivered, returned ya cancelled hai; is par naya PostEx shipment book nahi kiya ja sakta.`,
      order: orderToView(order),
    };
  }

  const customerName = (textArg(args, 'customer_name') || order.customer).trim();
  const phoneInput = textArg(args, 'phone') || order.phone;
  const customerPhone = normalizePhoneInput(phoneInput);
  const cityName = (textArg(args, 'city') || order.city).trim();
  const deliveryAddress = (textArg(args, 'address') || order.address).trim();
  const codAmount = isBlank(args.cod_amount) ? order.price : parseNumber(args.cod_amount);
  const piecesRaw = isBlank(args.pieces) ? 1 : parseNumber(args.pieces);
  const pieces = piecesRaw === null ? null : Math.floor(piecesRaw);
  const orderDetail =
    textArg(args, 'order_detail') ||
    `${order.product || 'Order'}${pieces && pieces > 1 ? ` x${pieces}` : ''}`;
  const pickupAddressCode = textArg(args, 'pickup_address_code') || undefined;
  const orderRefNumber = textArg(args, 'order_ref_number') || `SHEET-R${order.row}`;

  const missing: string[] = [];
  if (!customerName) missing.push('customer name');
  if (!isValidPakPhone(customerPhone)) missing.push('customer phone (03xxxxxxxxx)');
  if (!cityName) missing.push('city');
  if (!deliveryAddress) missing.push('complete delivery address');
  if (codAmount === null || codAmount < 0) missing.push('COD / sale price');
  if (pieces === null || pieces < 1 || pieces > 10000) missing.push('pieces (1 ya us se zyada)');

  const orderView = orderToView(order);
  if (missing.length > 0) {
    return {
      ok: false,
      needs_fields: true,
      missing_fields: missing,
      order: orderView,
      error: `Booking se pehle ye maloomat chahiye: ${missing.join(', ')}. Uzair se poochein; jab mil jayein to book_postex_parcel dobara call karein.`,
    };
  }

  const booking = {
    row: order.row,
    customer: customerName,
    phone: customerPhone,
    product: order.product,
    city: cityName,
    address: deliveryAddress,
    cod_amount: codAmount,
    pieces,
    order_detail: orderDetail,
    order_ref_number: orderRefNumber,
  };

  if (!hasBookingConfirmation(history, order, customerName)) {
    return {
      ok: false,
      needs_confirmation: true,
      order: orderView,
      booking_summary: booking,
      confirmation_question_hint: `Kya main Row ${order.row} (${customerName}) ka parcel PostEx par book kar doon? COD ${codAmount} rupees, city ${cityName}.`,
      error: `Booking abhi nahi ki. Pehle Uzair se saaf confirmation lein aur sawal mein "PostEx", customer ka naam ya "Row ${order.row}" zaroor likhein. Unke agle message mein haan/confirm aane par hi book_postex_parcel ko dobara call karein, sahi fields (order="${order.row}", city, address, phone, cod_amount, pieces) ke sath.`,
    };
  }

  let shipment;
  try {
    shipment = await createPostExShipment({
      customerName,
      customerPhone,
      cityName,
      deliveryAddress,
      codAmount: codAmount as number,
      pieces: pieces as number,
      orderDetail,
      orderRefNumber,
      pickupAddressCode,
    });
  } catch (error) {
    return {
      ok: false,
      error: messageFromError(error, 'PostEx booking nahi ho saki.'),
      order: orderView,
    };
  }

  let sheetUpdated = false;
  let sheetUpdateError = '';
  try {
    const update = await updateSheetOrderFields(order.row, {
      tracking: shipment.data.trackingNumber,
      city: shipment.data.cityName,
      address: deliveryAddress,
    });
    if (update.ok) {
      sheetUpdated = true;
    } else {
      sheetUpdateError = update.error ?? 'Google Sheet update nahi hua.';
    }
  } catch (error) {
    sheetUpdateError = messageFromError(error, 'Google Sheet update nahi hua.');
  }

  const updatedOrder = {
    ...orderView,
    tracking: shipment.data.trackingNumber,
    city: shipment.data.cityName,
    address: deliveryAddress,
  };

  return {
    ok: true,
    partial: !sheetUpdated,
    message: sheetUpdated
      ? `PostEx booking ho gayi (tracking ${shipment.data.trackingNumber}) aur Google Sheet row ${order.row} mein save ho gayi.`
      : `PostEx booking ho gayi (tracking ${shipment.data.trackingNumber}), lekin Google Sheet update nahi hua. Tracking number manually save karein.`,
    booking: { ...shipment.data, customer: customerName, phone: customerPhone, address: deliveryAddress, pieces },
    sheet_updated: sheetUpdated,
    sheet_save_error: sheetUpdateError || undefined,
    order: updatedOrder,
  };
}
