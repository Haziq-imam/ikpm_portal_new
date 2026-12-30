import { createClient } from '@supabase/supabase-js';

// Shared helpers for the outreach serverless functions (Vercel Node runtime).
// Files under api/_lib are not exposed as routes.

export interface Req {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: any;
}

export interface Res {
  status(code: number): Res;
  json(body: unknown): void;
  setHeader(name: string, value: string): void;
}

export function env(name: string): string {
  return process.env[name] || '';
}

export type AppRole = 'admin' | 'sales' | 'operation' | 'entomologist' | 'client';
export const STAFF_ROLES: AppRole[] = ['admin', 'sales', 'operation', 'entomologist'];

/** Full database access: server only. SUPABASE_SECRET_KEY must never have a VITE_ prefix. */
export function supabaseAdmin() {
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL');
  const key = env('SUPABASE_SECRET_KEY');
  if (!url || !key) throw new HttpError(500, 'SUPABASE_URL and SUPABASE_SECRET_KEY are not configured on the server.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export interface PortalUser {
  uid: string;
  displayName: string;
  businessEmail: string;
  role: AppRole;
}

/** Verifies the caller's Supabase token and reads their role from the database. */
export async function requirePortalUser(req: Req, roles: AppRole[] = STAFF_ROLES): Promise<PortalUser> {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw new HttpError(401, 'Sign in required.');

  const db = supabaseAdmin();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Invalid or expired session.');
  const { data: p } = await db.from('profiles').select('full_name, email, role, is_active').eq('id', data.user.id).maybeSingle();
  if (!p?.is_active) throw new HttpError(403, 'Your portal access is not active.');
  if (!roles.includes(p.role)) throw new HttpError(403, 'Your role is not allowed to do this.');
  return { uid: data.user.id, displayName: p.full_name, businessEmail: String(p.email).toLowerCase(), role: p.role };
}

/** Same rule as the portal's password form. */
export function assertPassword(password: unknown): string {
  if (typeof password !== 'string' || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new HttpError(400, 'Password must be at least 8 characters, with letters and numbers.');
  }
  return password;
}

/** Only allow attachments hosted in our own Cloudinary account, so the API can't be used to relay arbitrary links. */
export function assertOwnCloudinaryUrl(url: string) {
  const cloud = env('CLOUDINARY_CLOUD_NAME') || env('VITE_CLOUDINARY_CLOUD_NAME');
  let ok = false;
  try {
    const u = new URL(url);
    ok = u.protocol === 'https:' && u.hostname === 'res.cloudinary.com' && (!cloud || u.pathname.startsWith(`/${cloud}/`));
  } catch {
    ok = false;
  }
  if (!ok) throw new HttpError(400, `Attachment must be a Cloudinary URL from this account: ${url}`);
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function handle(fn: (req: Req, res: Res) => Promise<void>) {
  return async (req: Req, res: Res) => {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ error: 'Method not allowed' });
    }
    try {
      await fn(req, res);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Unexpected error' });
    }
  };
}
