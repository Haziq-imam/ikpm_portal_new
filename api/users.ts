// POST /api/users — an admin creates a login and its profile.
// Env (server only): SUPABASE_URL, SUPABASE_SECRET_KEY.
import { assertPassword, handle, HttpError, requirePortalUser, STAFF_ROLES, supabaseAdmin } from './_lib/shared.js';

export default handle(async (req, res) => {
  await requirePortalUser(req, ['admin']);
  const { email, password, fullName, phone, role, clientId } = req.body || {};
  if (!String(email || '').includes('@') || !String(fullName || '').trim()) throw new HttpError(400, 'Name and email are required.');
  if (![...STAFF_ROLES, 'client'].includes(role)) throw new HttpError(400, 'Unknown role.');
  if (role === 'client' && !clientId) throw new HttpError(400, 'Choose the client this login belongs to.');
  assertPassword(password);

  const db = supabaseAdmin();
  const created = await db.auth.admin.createUser({ email: email.trim(), password, email_confirm: true });
  if (created.error) throw new HttpError(400, created.error.message);
  const id = created.data.user.id;
  const profile = await db.from('profiles').insert({
    id,
    email: email.trim().toLowerCase(),
    full_name: fullName.trim(),
    phone: phone?.trim() || null,
    role,
    client_id: role === 'client' ? clientId : null,
  });
  if (profile.error) {
    await db.auth.admin.deleteUser(id);
    throw new HttpError(400, profile.error.message);
  }
  res.status(200).json({ ok: true, id });
});
