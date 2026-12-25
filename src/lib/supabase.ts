import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedConfig = '';

/**
 * Server-only Supabase client.
 * Uses the secret key from SUPABASE_KEY (never exposed to the browser).
 * Only import this from server components or server actions.
 */
export function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;

  if (!url || !key) {
    throw new Error('Supabase environment variables are missing');
  }

  // Re-create the client if env config changed (e.g. during development).
  const configId = `${url}|${key.slice(-6)}`;
  if (!cachedClient || cachedConfig !== configId) {
    cachedClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedConfig = configId;
  }

  return cachedClient;
}
