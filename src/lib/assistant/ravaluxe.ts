import { createHash, createSign } from 'node:crypto';

export type StatPeriod = 'today' | 'yesterday';

type VisitorsResult =
  | { available: true; active_users: number; page_views: number; source: 'ga4' }
  | { available: false; error: string };

type OrdersResult =
  | { available: true; count: number; source: 'woocommerce' }
  | { available: false; error: string };

export type RavaluxeStatsResult = {
  ok: boolean;
  site: 'ravaluxe.com';
  period: StatPeriod;
  date: string;
  timezone: 'Asia/Karachi';
  visitors: VisitorsResult;
  orders: OrdersResult;
};

const SITE_URL = 'https://ravaluxe.com';
const TIMEZONE = 'Asia/Karachi';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GA4_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';

function formatDateInKarachi(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value ?? '1970';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  const day = parts.find((part) => part.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

function getPeriodRange(period: StatPeriod): { date: string; startIso: string; endIso: string } {
  const now = new Date();
  const today = formatDateInKarachi(now);
  const target = period === 'yesterday' ? new Date(now.getTime() - 24 * 60 * 60 * 1000) : now;
  const date = formatDateInKarachi(target);
  // Asia/Karachi is UTC+05:00 all year (no daylight saving).
  const startIso = `${date}T00:00:00+05:00`;
  const endIso = period === 'yesterday' ? `${today}T00:00:00+05:00` : now.toISOString();
  return { date, startIso, endIso };
}

let cachedGoogleToken: { cacheKey: string; token: string; expiresAt: number } | null = null;

async function getGoogleAccessToken(email: string, privateKey: string): Promise<string> {
  const cacheKey = createHash('sha256').update(`${email}|${privateKey}`).digest('hex');
  if (cachedGoogleToken && cachedGoogleToken.cacheKey === cacheKey && cachedGoogleToken.expiresAt > Date.now()) {
    return cachedGoogleToken.token;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: email,
      scope: GA4_SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  ).toString('base64url');

  let assertion: string;
  try {
    const signer = createSign('RSA-SHA256');
    signer.update(`${header}.${payload}`);
    signer.end();
    assertion = `${header}.${payload}.${signer.sign(privateKey).toString('base64url')}`;
  } catch {
    throw new Error('GOOGLE_PRIVATE_KEY theek nahi hai. Service account JSON se private key dobara copy karein.');
  }

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });

  if (!response.ok) {
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new Error(
        'GA4 service account login fail hua. GOOGLE_SERVICE_ACCOUNT_EMAIL aur GOOGLE_PRIVATE_KEY check karein.',
      );
    }
    throw new Error(`Google login se jawab nahi mila (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Google login se access token nahi mila.');
  }

  const lifetimeSeconds = Math.max(120, (data.expires_in ?? 3600) - 120);
  cachedGoogleToken = {
    cacheKey,
    token: data.access_token,
    expiresAt: Date.now() + lifetimeSeconds * 1000,
  };
  return data.access_token;
}

async function getGa4Visitors(period: StatPeriod): Promise<VisitorsResult> {
  const rawPropertyId = (process.env.GA4_PROPERTY_ID ?? '').trim();
  const email = (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? '').trim();
  const rawPrivateKey = (process.env.GOOGLE_PRIVATE_KEY ?? '').trim();

  if (!rawPropertyId || !email || !rawPrivateKey) {
    return {
      available: false,
      error:
        'Visitors ka data abhi connected nahi hai. GA4_PROPERTY_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL aur GOOGLE_PRIVATE_KEY add karein.',
    };
  }

  const propertyId = rawPropertyId.replace(/^properties\//, '');
  if (!/^\d+$/.test(propertyId)) {
    return {
      available: false,
      error: 'GA4_PROPERTY_ID galat lag raha hai (sirf numbers honi chahiye).',
    };
  }

  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');

  try {
    const accessToken = await getGoogleAccessToken(email, privateKey);
    const response = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          dateRanges: [
            {
              startDate: period === 'today' ? 'today' : 'yesterday',
              endDate: period === 'today' ? 'today' : 'yesterday',
            },
          ],
          metrics: [{ name: 'activeUsers' }, { name: 'screenPageViews' }],
        }),
        signal: AbortSignal.timeout(15000),
        cache: 'no-store',
      },
    );

    if (!response.ok) {
      if (response.status === 401) {
        return { available: false, error: 'GA4 authentication fail hui. Service account key check karein.' };
      }
      if (response.status === 403) {
        return {
          available: false,
          error:
            'GA4 permission nahi mili. Service account ko GA4 property mein Viewer access dein.',
        };
      }
      if (response.status === 404) {
        return { available: false, error: 'GA4 property nahi mili. GA4_PROPERTY_ID check karein.' };
      }
      return { available: false, error: `GA4 se data nahi mila (HTTP ${response.status}).` };
    }

    const data = (await response.json()) as {
      rows?: { metricValues?: { value?: string }[] }[];
    };
    const values = data.rows?.[0]?.metricValues ?? [];
    const activeUsers = Number(values[0]?.value ?? 0);
    const pageViews = Number(values[1]?.value ?? 0);

    return {
      available: true,
      active_users: Number.isFinite(activeUsers) ? activeUsers : 0,
      page_views: Number.isFinite(pageViews) ? pageViews : 0,
      source: 'ga4',
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    if (message.startsWith('GOOGLE_PRIVATE_KEY') || message.startsWith('GA4 ')) {
      return { available: false, error: message };
    }
    return {
      available: false,
      error: timedOut
        ? 'GA4 ne jawab dene mein waqt laga diya.'
        : 'GA4 se rabta nahi ho raha. Internet aur service account settings check karein.',
    };
  }
}

async function getWooCommerceOrders(
  period: StatPeriod,
  startIso: string,
  endIso: string,
): Promise<OrdersResult> {
  const consumerKey = (process.env.WOOCOMMERCE_CONSUMER_KEY ?? '').trim();
  const consumerSecret = (process.env.WOOCOMMERCE_CONSUMER_SECRET ?? '').trim();

  if (!consumerKey || !consumerSecret) {
    return {
      available: false,
      error:
        'Orders ka data abhi connected nahi hai. WOOCOMMERCE_CONSUMER_KEY aur WOOCOMMERCE_CONSUMER_SECRET add karein.',
    };
  }

  let siteUrl = (process.env.WOOCOMMERCE_URL ?? SITE_URL).trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(siteUrl)) siteUrl = `https://${siteUrl}`;

  try {
    const url = new URL(`${siteUrl}/wp-json/wc/v3/orders`);
    url.searchParams.set('after', startIso);
    url.searchParams.set('before', endIso);
    url.searchParams.set('per_page', '100');
    url.searchParams.set('_fields', 'id');
    url.searchParams.set('status', 'any');

    const auth = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');
    const response = await fetch(url, {
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    });

    if (!response.ok) {
      if (response.status === 401) {
        return {
          available: false,
          error: 'WooCommerce keys galat hain ya read permission nahi hai.',
        };
      }
      if (response.status === 403) {
        return { available: false, error: 'WooCommerce API access block hai.' };
      }
      if (response.status === 404) {
        return { available: false, error: 'WooCommerce REST API nahi mila. URL check karein.' };
      }
      return { available: false, error: `WooCommerce se data nahi mila (HTTP ${response.status}).` };
    }

    const totalHeader = response.headers.get('x-wp-total');
    let total = totalHeader !== null && totalHeader.trim() !== '' ? Number(totalHeader) : NaN;
    if (!Number.isFinite(total)) {
      const rows = (await response.json()) as unknown;
      total = Array.isArray(rows) ? rows.length : 0;
    }

    return { available: true, count: total, source: 'woocommerce' };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    return {
      available: false,
      error: timedOut
        ? `WooCommerce (${period}) ne jawab dene mein waqt laga diya.`
        : 'WooCommerce se rabta nahi ho raha. Internet aur site URL check karein.',
    };
  }
}

export async function getRavaluxeStats(period: StatPeriod = 'today'): Promise<RavaluxeStatsResult> {
  const { date, startIso, endIso } = getPeriodRange(period);
  const [visitors, orders] = await Promise.all([
    getGa4Visitors(period),
    getWooCommerceOrders(period, startIso, endIso),
  ]);

  return {
    ok: visitors.available || orders.available,
    site: 'ravaluxe.com',
    period,
    date,
    timezone: TIMEZONE,
    visitors,
    orders,
  };
}
