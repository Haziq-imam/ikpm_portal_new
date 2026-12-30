// The server functions that create logins, with Supabase replaced by a stand-in.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import setupAdmin from '../../api/setup-admin';
import users from '../../api/users';

const state = vi.hoisted(() => ({ role: 'admin', active: true, claimed: false, created: [] as string[] }));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'caller' } }, error: null }),
      admin: {
        createUser: async ({ email }: { email: string }) => {
          state.created.push(email);
          return { data: { user: { id: 'new' } }, error: null };
        },
        deleteUser: async () => ({}),
      },
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: { full_name: 'A', email: 'a@x.pk', role: state.role, is_active: state.active } }) }),
      }),
      insert: async () => ({ error: table === 'app_setup' && state.claimed ? { message: 'duplicate' } : null }),
      update: () => ({ eq: async () => ({}) }),
      delete: () => ({ eq: async () => ({}) }),
    }),
  }),
}));

async function call(fn: typeof users, body: unknown, token = 'token') {
  let status = 0;
  const res = {
    status(code: number) { status = code; return res; },
    json() {},
    setHeader() {},
  };
  await fn({ method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body }, res);
  return status;
}

const newUser = { email: 'new@x.pk', password: 'abcd1234', fullName: 'New', role: 'sales' };
const newAdmin = { email: 'owner@x.pk', password: 'abcd1234', fullName: 'Owner', setupKey: 'right-key' };

beforeEach(() => {
  Object.assign(state, { role: 'admin', active: true, claimed: false, created: [] });
  process.env.SUPABASE_URL = 'http://localhost';
  process.env.SUPABASE_SECRET_KEY = 'test';
  process.env.SETUP_KEY = 'right-key';
});

describe('/api/users', () => {
  it('lets an active admin create a login', async () => {
    expect(await call(users, newUser)).toBe(200);
  });

  it.each(['sales', 'operation', 'entomologist', 'client'])('refuses %s', async (role) => {
    state.role = role;
    expect(await call(users, { ...newUser, role: 'admin' })).toBe(403);
    expect(state.created).toEqual([]);
  });

  it('refuses a paused admin and a missing token', async () => {
    state.active = false;
    expect(await call(users, newUser)).toBe(403);
    expect(await call(users, newUser, '')).toBe(401);
  });
});

describe('/api/setup-admin', () => {
  it('needs the server setup key', async () => {
    expect(await call(setupAdmin, { ...newAdmin, setupKey: 'IKPM2026' })).toBe(403);
    expect(state.created).toEqual([]);
  });

  it('works once only', async () => {
    expect(await call(setupAdmin, newAdmin)).toBe(200);
    state.claimed = true;
    expect(await call(setupAdmin, newAdmin)).toBe(409);
    expect(state.created).toHaveLength(1);
  });
});
