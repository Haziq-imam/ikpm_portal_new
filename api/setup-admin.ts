// POST /api/setup-admin — creates the first admin, once.
// Env (server only): SUPABASE_URL, SUPABASE_SECRET_KEY, SETUP_KEY.
import { createHash, timingSafeEqual } from 'node:crypto';
import { assertPassword, env, handle, HttpError, supabaseAdmin } from './_lib/shared.js';

const digest = (s: string) => createHash('sha256').update(s).digest();

export default handle(async (req, res) => {
  const expected = env('SETUP_KEY');
  if (!expected) throw new HttpError(500, 'SETUP_KEY is not configured on the server.');
  const { email, password, fullName, setupKey } = req.body || {};
  if (!timingSafeEqual(digest(String(setupKey || '').trim()), digest(expected))) throw new HttpError(403, 'Invalid setup key.');
  if (!String(email || '').includes('@') || !String(fullName || '').trim()) throw new HttpError(400, 'Name and email are required.');
  assertPassword(password);

  const db = supabaseAdmin();
  // The single-row table is claimed first, so two requests can't both create an admin
  const claim = await db.from('app_setup').insert({ id: true });
  if (claim.error) throw new HttpError(409, 'The portal already has an administrator.');

  const created = await db.auth.admin.createUser({ email: email.trim(), password, email_confirm: true });
  if (created.error) {
    await db.from('app_setup').delete().eq('id', true);
    throw new HttpError(400, created.error.message);
  }
  const id = created.data.user.id;
  const profile = await db.from('profiles').insert({ id, email: email.trim().toLowerCase(), full_name: fullName.trim(), role: 'admin' });
  if (profile.error) {
    await db.auth.admin.deleteUser(id);
    await db.from('app_setup').delete().eq('id', true);
    throw new HttpError(500, profile.error.message);
  }
  await db.from('app_setup').update({ admin_id: id }).eq('id', true);
  res.status(200).json({ ok: true });
});
