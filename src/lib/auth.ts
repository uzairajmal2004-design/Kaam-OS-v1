import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export const SESSION_COOKIE_NAME = 'kaam_session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function getPassword(): string | null {
  const password = process.env.APP_PASSWORD;
  return password && password.length > 0 ? password : null;
}

function signingKey(password: string): Buffer {
  return createHash('sha256').update(`kaam-os-session:${password}`).digest();
}

function sign(expiry: string, password: string): string {
  return createHmac('sha256', signingKey(password)).update(expiry).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

/** Returns null when APP_PASSWORD is not configured on the server. */
export function checkPassword(password: string): boolean | null {
  const expected = getPassword();
  if (!expected) return null;
  return safeEqual(password, expected);
}

export function verifySessionToken(token: string | undefined): boolean {
  const password = getPassword();
  if (!token || !password) return false;

  const separator = token.indexOf('.');
  if (separator <= 0) return false;

  const expiry = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  if (!/^\d+$/.test(expiry) || !signature) return false;
  if (Number(expiry) <= Math.floor(Date.now() / 1000)) return false;

  return safeEqual(signature, sign(expiry, password));
}

export function isSessionConfigured(): boolean {
  return getPassword() !== null;
}

export function createSessionToken(): string {
  const password = getPassword();
  if (!password) throw new Error('APP_PASSWORD is not configured');

  const expiry = String(Math.floor(Date.now() / 1000) + SESSION_MAX_AGE);
  return `${expiry}.${sign(expiry, password)}`;
}

function getRequestToken(request: Request): string | undefined {
  const authorization = request.headers.get('authorization');
  if (authorization) {
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (match) return match[1].trim();
  }

  const cookieHeader = request.headers.get('cookie') ?? '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${SESSION_COOKIE_NAME}=`)) continue;
    const value = trimmed.slice(SESSION_COOKIE_NAME.length + 1);
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return undefined;
}

export function isRequestAuthorized(request: Request): boolean {
  return verifySessionToken(getRequestToken(request));
}

export async function isLoggedIn(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE_NAME)?.value);
}

export async function createSession(): Promise<void> {
  const token = createSessionToken();
  const store = await cookies();

  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
}

export async function requireSession(): Promise<void> {
  if (!(await isLoggedIn())) {
    redirect('/login');
  }
}
