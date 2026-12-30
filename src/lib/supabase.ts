import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

if (!url || !key) console.warn('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.');

// The publishable key is safe in the browser: Row Level Security decides what each user can reach.
export const supabase = createClient(url || 'http://localhost:54321', key || 'missing-key');

/** The signed-in user's token, for calls to our own /api functions. */
export async function accessToken(): Promise<string | undefined> {
  return (await supabase.auth.getSession()).data.session?.access_token;
}

/** POSTs to a serverless function and returns its JSON, or throws its error message. */
export async function postApi<T = { ok: boolean }>(path: string, body: unknown): Promise<T> {
  const token = await accessToken();
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!data) throw new Error('The server function did not answer. Check the terminal running the portal.');
  if (!res.ok) throw new Error(data.error || `Request failed (HTTP ${res.status})`);
  return data as T;
}
