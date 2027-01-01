const DEFAULT_SHEET_ID = "1Jc7vlOPKQZ5fpotcNUjyO0UdFEo7Bw35oacadINHQtk";

export const SHEET_WRITE_SETUP_MESSAGE =
  "Google Sheet write setup pending hai: Vercel mein GOOGLE_SHEETS_WEBAPP_URL aur GOOGLE_SHEETS_WEBAPP_SECRET add karke redeploy karein.";

export class GoogleSheetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleSheetError";
  }
}

export type SheetOrder = {
  row: number;
  customer: string;
  price: number | null;
  delivery: number | null;
  status: string;
  product: string;
  note: string;
  tracking: string;
  phone: string;
  extra: number | null;
  net: number | null;
  cost: number | null;
  profit: number | null;
  aashiNote: string;
  city: string;
  address: string;
};

export type SheetOrderView = {
  row: number;
  customer: string;
  product: string;
  status: string;
  price: number | null;
  delivery: number | null;
  extra: number | null;
  net: number | null;
  cost: number | null;
  profit: number | null;
  tracking: string;
  phone: string;
  note: string;
  aashi_note: string;
  city: string;
  address: string;
};

export type SheetSearchResult = {
  ok: true;
  source: "Google Sheet";
  sheet_id: string;
  total_ordered_rows: number;
  matched: number;
  returned: number;
  orders: SheetOrderView[];
  hint: string;
};

export type SheetOrderInput = {
  customer: string;
  price?: number;
  delivery?: number;
  status?: string;
  product: string;
  note?: string;
  tracking?: string;
  phone: string;
  extra?: number;
  cost?: number;
  aashi_note?: string;
  city?: string;
  address?: string;
};

export type SheetOrderUpdateFields = Partial<SheetOrderInput>;

export type SheetBridgeResult = {
  ok: boolean;
  needs_setup?: boolean;
  error?: string;
  [key: string]: unknown;
};

export function getGoogleSheetId(): string {
  const configured = (process.env.GOOGLE_SHEET_ID ?? "").trim();
  return configured || DEFAULT_SHEET_ID;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === "") {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else if (ch === "\r") {
      if (input[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function cell(row: string[], index: number): string {
  return (row[index] ?? "").trim();
}

export function parseSheetNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/,/g, "").replace(/[^\d.-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "." || cleaned === "-.") return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed * 100) / 100;
}

export function orderToView(order: SheetOrder): SheetOrderView {
  return {
    row: order.row,
    customer: order.customer,
    product: order.product,
    status: order.status,
    price: order.price,
    delivery: order.delivery,
    extra: order.extra,
    net: order.net,
    cost: order.cost,
    profit: order.profit,
    tracking: order.tracking,
    phone: order.phone,
    note: order.note,
    aashi_note: order.aashiNote,
    city: order.city,
    address: order.address,
  };
}

export async function readSheetOrders(): Promise<SheetOrder[]> {
  const sheetId = getGoogleSheetId();
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/export?format=csv`;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "text/csv" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    throw new GoogleSheetError(
      `Google Sheet read nahi ho saka: ${error instanceof Error ? error.message : "network error"}`
    );
  }

  const text = await response.text();
  if (!response.ok) {
    throw new GoogleSheetError(
      `Google Sheet read fail hua (HTTP ${response.status}). Sheet link-view access check karein.`
    );
  }
  if (/^\s*<(!doctype|html)/i.test(text)) {
    throw new GoogleSheetError(
      "Google Sheet public CSV access nahi de raha. Sheet sharing ko 'Anyone with the link - Viewer' par set karein."
    );
  }

  const rows = parseCsv(text);
  const orders: SheetOrder[] = [];

  for (let index = 2; index < rows.length; index += 1) {
    const row = rows[index];
    if (!row || row.every((value) => value.trim() === "")) continue;

    const customer = cell(row, 0);
    const product = cell(row, 4);
    const tracking = cell(row, 6);
    const phone = cell(row, 7);
    if (!customer && !product && !tracking && !phone) continue;

    const price = parseSheetNumber(cell(row, 1));
    const delivery = parseSheetNumber(cell(row, 2));
    const extra = parseSheetNumber(cell(row, 8));
    const sheetNet = parseSheetNumber(cell(row, 9));
    const cost = parseSheetNumber(cell(row, 10));
    const sheetProfit = parseSheetNumber(cell(row, 11));

    const net =
      sheetNet !== null
        ? sheetNet
        : price !== null && delivery !== null
          ? price - delivery - (extra ?? 0)
          : null;
    const profit =
      sheetProfit !== null ? sheetProfit : net !== null && cost !== null ? net - cost : null;

    orders.push({
      row: index + 1,
      customer,
      price,
      delivery,
      status: cell(row, 3),
      product,
      note: cell(row, 5),
      tracking,
      phone,
      extra,
      net,
      cost,
      profit,
      aashiNote: cell(row, 17),
      city: cell(row, 18),
      address: cell(row, 19),
    });
  }

  return orders;
}

type StatusFilter = "all" | "delivered" | "undelivered" | "returned" | "pending";

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

function classifyStatus(order: SheetOrder): StatusFilter {
  const status = normalizeText(order.status).replace(/[^a-z]/g, "");
  const note = normalizeText(order.note);
  if (status.includes("return") || note.includes("return")) return "returned";
  if (status.includes("undeliv") || status.includes("undeliver")) return "undelivered";
  if (status.includes("deliver")) return "delivered";
  return "pending";
}

function parseStatusFilter(value: string | undefined): StatusFilter {
  const normalized = normalizeText(value ?? "");
  if (!normalized || normalized === "all" || normalized === "any") return "all";
  if (normalized.includes("return")) return "returned";
  if (normalized.includes("undeliver") || normalized.includes("undeliv") || normalized.includes("pending")) {
    return normalized.includes("pending") ? "pending" : "undelivered";
  }
  if (normalized.includes("deliver")) return "delivered";
  return "all";
}

function matchScore(order: SheetOrder, query: string, queryDigits: string): number {
  const q = normalizeText(query);
  if (!q) return 1;

  const customer = normalizeText(order.customer);
  const product = normalizeText(order.product);
  const tracking = normalizeText(order.tracking);
  const note = normalizeText(order.note);
  const status = normalizeText(order.status);
  const phoneDigits = digitsOnly(order.phone);
  const trackingDigits = digitsOnly(order.tracking);
  let score = 0;

  if (tracking && tracking === q) score = Math.max(score, 130);
  if (customer === q) score = Math.max(score, 110);
  if (customer.startsWith(q)) score = Math.max(score, 95);
  if (customer.includes(q)) score = Math.max(score, 75);
  if (tracking && tracking.includes(q)) score = Math.max(score, 85);
  if (queryDigits.length >= 3 && phoneDigits.includes(queryDigits)) {
    score = Math.max(score, phoneDigits === queryDigits ? 105 : 85);
  }
  if (queryDigits.length >= 3 && trackingDigits.includes(queryDigits)) {
    score = Math.max(score, trackingDigits === queryDigits ? 125 : 80);
  }
  if (product.includes(q)) score = Math.max(score, 60);
  if (note.includes(q)) score = Math.max(score, 35);
  if (status.includes(q)) score = Math.max(score, 30);
  return score;
}

export async function searchSheetOrders(input: {
  query?: string;
  status?: string;
  limit?: number;
}): Promise<SheetSearchResult> {
  const all = await readSheetOrders();
  const filter = parseStatusFilter(input.status);
  const query = (input.query ?? "").trim();
  const queryDigits = digitsOnly(query);
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 8), 1), 30);

  const filtered = filter === "all" ? all : all.filter((order) => classifyStatus(order) === filter);
  let ranked: { order: SheetOrder; score: number }[];

  if (!query) {
    ranked = filtered
      .slice()
      .reverse()
      .map((order) => ({ order, score: 1 }));
  } else {
    ranked = filtered
      .map((order) => ({ order, score: matchScore(order, query, queryDigits) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || b.order.row - a.order.row);
  }

  const selected = ranked.slice(0, limit);
  return {
    ok: true,
    source: "Google Sheet",
    sheet_id: getGoogleSheetId(),
    total_ordered_rows: all.length,
    matched: ranked.length,
    returned: selected.length,
    orders: selected.map((entry) => orderToView(entry.order)),
    hint:
      "Sheet mein order date column nahi hai, is liye 'aaj ke orders' mat banao; ye latest matching rows hain.",
  };
}

export function formatOrderLine(order: SheetOrder): string {
  const parts = [`Row ${order.row}`, order.customer || "Unknown customer", order.product || "No product"];
  if (order.status) parts.push(order.status);
  if (order.tracking) parts.push(`Tracking ${order.tracking}`);
  return parts.join(" | ");
}

export function findExactMatches(orders: SheetOrder[], ref: string): SheetOrder[] {
  const raw = ref.trim();
  const lower = normalizeText(raw);
  const digits = digitsOnly(raw);
  if (!raw) return [];

  const byTracking = orders.filter(
    (order) => order.tracking && normalizeText(order.tracking) === lower
  );
  if (byTracking.length > 0) return byTracking;

  const byPhone = orders.filter((order) => {
    const phoneDigits = digitsOnly(order.phone);
    return phoneDigits.length > 0 && digits.length >= 7 && phoneDigits === digits;
  });
  if (byPhone.length > 0) return byPhone;

  const rowNumber = Number(raw);
  if (Number.isInteger(rowNumber) && rowNumber >= 3) {
    const byRow = orders.filter((order) => order.row === rowNumber);
    if (byRow.length > 0) return byRow;
  }

  const byCustomer = orders.filter((order) => normalizeText(order.customer) === lower);
  if (byCustomer.length > 0) return byCustomer;

  return [];
}

export async function resolveSheetOrder(ref: string): Promise<
  | { ok: true; order: SheetOrder }
  | { ok: false; error: string; candidates?: SheetOrderView[] }
> {
  const raw = ref.trim();
  if (!raw) return { ok: false, error: "Order reference ya customer name zaroori hai." };

  const orders = await readSheetOrders();
  const exact = findExactMatches(orders, raw);
  if (exact.length === 1) return { ok: true, order: exact[0] };
  if (exact.length > 1) {
    return {
      ok: false,
      error: `Ek se zyada orders match hue (${exact.length}). Row number, tracking number, ya phone se confirm karein.`,
      candidates: exact.slice(0, 8).map(orderToView),
    };
  }

  const queryDigits = digitsOnly(raw);
  const partial = orders
    .map((order) => ({ order, score: matchScore(order, raw, queryDigits) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.order.row - a.order.row);

  if (partial.length === 1) return { ok: true, order: partial[0].order };
  if (partial.length > 1) {
    return {
      ok: false,
      error: `Order clearly match nahi hua (${partial.length} possible matches). Row ya tracking number batayein.`,
      candidates: partial.slice(0, 8).map((entry) => orderToView(entry.order)),
    };
  }
  return { ok: false, error: `Order nahi mila: "${raw}". Customer ka poora naam, phone, tracking, ya sheet row batayein.` };
}

export function getSheetWriteConfig(): { url: string; secret: string } | null {
  const url = (process.env.GOOGLE_SHEETS_WEBAPP_URL ?? "").trim();
  const secret = (process.env.GOOGLE_SHEETS_WEBAPP_SECRET ?? "").trim();
  if (!url || !secret) return null;
  if (!/^https:\/\//i.test(url)) return null;
  return { url, secret };
}

export function isSheetWriteConfigured(): boolean {
  return getSheetWriteConfig() !== null;
}

async function parseBridgeResponse(response: Response): Promise<SheetBridgeResult> {
  const text = await response.text();
  if (/^\s*<(!doctype|html)/i.test(text)) {
    return {
      ok: false,
      error:
        "Google Apps Script web app ne HTML return kiya. Deployment access 'Anyone' par set karein aur URL /exec wala use karein.",
    };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return {
      ok: false,
      error: `Google Apps Script ka jawab samajh nahi aaya (HTTP ${response.status}).`,
    };
  }
  if (!data || typeof data !== "object") {
    return { ok: false, error: "Google Apps Script ne khali jawab diya." };
  }
  const record = data as Record<string, unknown>;
  if (record.ok !== true) {
    return {
      ok: false,
      error:
        typeof record.error === "string" && record.error.trim()
          ? record.error
          : typeof record.message === "string" && record.message.trim()
            ? record.message
            : `Google Sheet write fail hua (HTTP ${response.status}).`,
    };
  }
  return { ...record, ok: true };
}

export async function callSheetBridge(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<SheetBridgeResult> {
  const config = getSheetWriteConfig();
  if (!config) {
    return { ok: false, needs_setup: true, error: SHEET_WRITE_SETUP_MESSAGE };
  }

  const body = { token: config.secret, action, ...payload };
  let response: Response;
  try {
    response = await fetch(config.url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "network error";
    return {
      ok: false,
      error: `Google Sheet ka jawab nahi mila (${detail}). Write ho bhi sakta hai; dobara try karne se pehle Google Sheet check karein.`,
    };
  }

  return parseBridgeResponse(response);
}

export function appendSheetOrder(input: SheetOrderInput): Promise<SheetBridgeResult> {
  return callSheetBridge("append_order", { order: input });
}

export function updateSheetOrderFields(
  row: number,
  fields: SheetOrderUpdateFields
): Promise<SheetBridgeResult> {
  return callSheetBridge("update_order", { row, fields });
}

export function addSheetFollowup(input: {
  id: string;
  due_at: string;
  customer: string;
  order_row?: number;
  tracking?: string;
  note: string;
}): Promise<SheetBridgeResult> {
  return callSheetBridge("add_followup", { followup: input });
}
