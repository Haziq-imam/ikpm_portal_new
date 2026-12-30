// Runs the real migrations on an in-memory Postgres (PGlite) with a stand-in for Supabase's auth schema.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const dir = resolve(__dirname, '../../supabase/migrations');
const ids = {
  admin: '00000000-0000-0000-0000-00000000000a',
  sales: '00000000-0000-0000-0000-00000000000b',
  sales2: '00000000-0000-0000-0000-00000000000e',
  operation: '00000000-0000-0000-0000-00000000000c',
  entomologist: '00000000-0000-0000-0000-00000000000d',
  clientA: '00000000-0000-0000-0000-0000000000a1',
  clientB: '00000000-0000-0000-0000-0000000000b1',
};
type Who = keyof typeof ids;

let db: PGlite;

/** Runs one statement as a signed-in user, exactly as the Data API would. */
async function as<T = Record<string, unknown>>(who: Who, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [ids[who]]);
  await db.exec('set role authenticated');
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`);
  }
}

const one = async <T = string>(who: Who, sql: string, params: unknown[] = []) =>
  Object.values((await as(who, sql, params))[0])[0] as T;

const count = async (who: Who, table: string) => Number(await one(who, `select count(*) from public.${table}`));

const clientIds = { a: '', b: '' };
let openLead = '';
let jobA = '';
let reportA = '';
let pco = '';

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
  `);
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(resolve(dir, file), 'utf-8'));
  }

  for (const [key, id] of Object.entries(ids)) {
    await db.query('insert into auth.users (id) values ($1)', [id]);
    if (!key.startsWith('client')) {
      await db.query('insert into public.profiles (id, email, full_name, role) values ($1, $2, $3, $4)', [id, `${key}@test.pk`, key, key.replace(/\d/, '')]);
    }
  }

  for (const [key, phone] of [['a', '0300-1111111'], ['b', '0300-2222222']] as const) {
    clientIds[key] = await one('admin', 'insert into public.clients (name, phone) values ($1, $2) returning id', [`Client ${key}`, phone]);
    const user = key === 'a' ? ids.clientA : ids.clientB;
    await db.query(`insert into public.profiles (id, email, full_name, role, client_id) values ($1, $2, $3, 'client', $4)`, [user, `${key}@client.pk`, key, clientIds[key]]);
  }
  pco = await one('admin', `insert into public.employees (name) values ('PCO One') returning id`);

  for (const key of ['a', 'b'] as const) {
    const service = await one('operation', `insert into public.client_services (client_id, name) values ($1, 'Cockroach control') returning id`, [clientIds[key]]);
    const job = await one('operation', `insert into public.service_jobs (client_service_id, scheduled_date) values ($1, '2026-12-28') returning id`, [service]);
    const report = await one('operation', `select public.submit_report($1, '2026-12-28', $2, 500)`, [job, pco]);
    await as('operation', `insert into public.documents (service_report_id, title, url, file_name) values ($1, 'Report', 'https://example.test/r.pdf', 'r.pdf')`, [report]);
    if (key === 'a') {
      jobA = job;
      reportA = report;
    }
  }

  openLead = await one('sales', `insert into public.leads (title, contact_name, phone) values ('Cafe', 'Sana', '0311-3333333') returning id`);
}, 60_000);

describe('every table', () => {
  it('has Row Level Security on and nothing granted to anonymous visitors', async () => {
    const off = await db.query(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`);
    expect(off.rows).toEqual([]);
    const anon = await db.query(`select table_name from information_schema.role_table_grants where grantee = 'anon'`);
    expect(anon.rows).toEqual([]);
  });
});

describe('before sign-in', () => {
  it('only answers whether the first admin exists', async () => {
    await db.exec('set role anon');
    try {
      expect((await db.query('select public.is_initialized() as done')).rows).toEqual([{ done: false }]);
      await expect(db.query('select * from public.app_setup')).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec('reset role');
    }
  });
});

describe('client', () => {
  it('reads only its own records', async () => {
    expect(await as('clientA', 'select id from public.clients')).toEqual([{ id: clientIds.a }]);
    expect(await count('clientA', 'client_services')).toBe(1);
    expect(await count('clientA', 'service_jobs')).toBe(1);
  });

  it('never sees PCO, cost, lead or report data', async () => {
    for (const table of ['employees', 'service_report_costs', 'service_reports', 'leads', 'proposals', 'audit_logs']) {
      expect(await count('clientA', table), table).toBe(0);
    }
  });

  it('cannot write', async () => {
    await expect(as('clientA', `insert into public.sites (client_id, name) values ($1, 'x')`, [clientIds.a])).rejects.toThrow(/row-level security/);
  });
});

describe('sales', () => {
  it('cannot read any client data', async () => {
    for (const table of ['clients', 'sites', 'client_services', 'service_jobs', 'documents', 'employees']) {
      expect(await count('sales', table), table).toBe(0);
    }
    expect(await as('sales', `select id from public.profiles where role = 'client'`)).toEqual([]);
  });

  it('cannot perform an inspection or convert a lead', async () => {
    const inspection = await one('sales', `insert into public.inspections (lead_id, scheduled_date) values ($1, '2026-12-29') returning id`, [openLead]);
    await expect(as('sales', `update public.inspections set status = 'done' where id = $1`, [inspection])).rejects.toThrow(/only align/);
    await expect(as('sales', `select public.add_lead_as_client($1)`, [openLead])).rejects.toThrow(/Only an admin or entomologist/);
    await expect(as('sales', `update public.leads set stage = 'converted' where id = $1`, [openLead])).rejects.toThrow();
  });
});

describe('shared pool and My sales', () => {
  let mine = '';
  const visible = async (who: Who, table: string, column = 'lead_id') =>
    Number(await one(who, `select count(*) from public.${table} where ${column} = $1`, [mine]));

  it('shows a pool lead to every salesperson', async () => {
    mine = await one('sales', `insert into public.leads (title, contact_name, phone) values ('Pool', '', '0322-4444444') returning id`);
    expect(await visible('sales2', 'leads', 'id')).toBe(1);
  });

  it('hides a lead and its history from others once someone moves it to their sales', async () => {
    await as('sales', 'update public.leads set owner_id = $1 where id = $2', [ids.sales, mine]);
    await as('sales', `insert into public.lead_activities (lead_id, kind, note) values ($1, 'follow_up', 'call')`, [mine]);
    await as('sales', `insert into public.inspections (lead_id, scheduled_date) values ($1, '2026-12-30')`, [mine]);
    for (const table of ['lead_activities', 'inspections']) {
      expect(await visible('sales', table), table).toBe(1);
      expect(await visible('sales2', table), table).toBe(0);
    }
    expect(await visible('sales2', 'leads', 'id')).toBe(0);
    expect(await visible('admin', 'leads', 'id')).toBe(1);
  });

  it('lets nobody take or give away an owned lead', async () => {
    expect(await as('sales2', 'update public.leads set owner_id = $1 where id = $2 returning id', [ids.sales2, mine])).toEqual([]);
    await expect(as('sales', 'update public.leads set owner_id = $1 where id = $2', [ids.sales2, mine])).rejects.toThrow(/row-level security/);
    await expect(as('sales2', `insert into public.lead_activities (lead_id, kind) values ($1, 'note')`, [mine])).rejects.toThrow(/row-level security/);
  });
});

describe('entomologist inspections', () => {
  it('can be for a client, and Sales never sees client ones', async () => {
    const lead = await one('sales', `insert into public.leads (title, contact_name, phone) values ('New site', '', '0333-5555555') returning id`);
    const inspection = await one('entomologist', `insert into public.inspections (client_id, site, scheduled_date) values ($1, 'Factory', '2026-12-30') returning id`, [clientIds.a]);
    expect(await as('sales', 'select id from public.inspections where id = $1', [inspection])).toEqual([]);
    expect(await as('clientA', 'select id from public.inspections')).toEqual([]);
    await expect(as('entomologist', `insert into public.inspections (scheduled_date) values ('2026-12-30')`)).rejects.toThrow(/inspections_subject/);
    await expect(as('sales', `insert into public.inspections (lead_id, client_id, scheduled_date) values ($1, $2, '2026-12-30')`, [lead, clientIds.a])).rejects.toThrow(/only align/);
  });
});

describe('roles', () => {
  it('cannot be changed by their owner, including an admin', async () => {
    for (const who of ['sales', 'operation', 'entomologist', 'clientA', 'admin'] as const) {
      await expect(as(who, `update public.profiles set role = $1, client_id = null where id = $2`, [who === 'admin' ? 'sales' : 'admin', ids[who]]), who)
        .rejects.toThrow(/own role|row-level security/);
    }
  });

  it('cannot be created from the browser', async () => {
    await expect(as('admin', `insert into public.profiles (id, email, full_name, role) values (gen_random_uuid(), 'x@x.pk', 'x', 'admin')`))
      .rejects.toThrow(/permission denied/);
  });
});

describe('service flow', () => {
  const status = () => one('operation', 'select status from public.service_jobs where id = $1', [jobA]);

  it('completes the visit on submit, shows the client its files and locks the date', async () => {
    expect(await status()).toBe('completed');
    expect(await count('clientA', 'documents')).toBe(1);
    await expect(as('operation', `update public.service_jobs set scheduled_date = '2027-01-01' where id = $1`, [jobA])).rejects.toThrow(/cannot change/);
    await expect(as('operation', `update public.service_jobs set status = 'aligned' where id = $1`, [jobA])).rejects.toThrow(/permission denied/);
  });

  it('lets Operation correct a report, and nobody verify or send one back', async () => {
    await as('operation', `select public.submit_report($1, '2026-12-28', $2, 600)`, [jobA, pco]);
    expect(await status()).toBe('completed');
    for (const who of ['operation', 'entomologist', 'admin'] as const) {
      await as(who, `update public.service_reports set status = 'verified' where id = $1`, [reportA]).catch(() => {});
    }
    expect(await one('operation', 'select status from public.service_reports where id = $1', [reportA])).toBe('submitted');
  });
});

describe('add as client', () => {
  it('copies the lead, hides it from Sales and leaves only the Converted status', async () => {
    const client = await one('entomologist', 'select public.add_lead_as_client($1)', [openLead]);
    expect(await one('admin', 'select name from public.clients where id = $1', [client])).toBe('Cafe');
    expect(await as('sales', 'select id from public.leads where id = $1', [openLead])).toEqual([]);
    expect(await as('sales', 'select id from public.inspections where lead_id = $1', [openLead])).toEqual([]);
    expect(await as('sales', 'select title from public.lead_conversions')).toEqual([{ title: 'Cafe' }]);
  });

  it('blocks a second client with the same phone number', async () => {
    const lead = await one('sales', `insert into public.leads (title, contact_name, phone) values ('Again', 'Ali', '+92 300 1111111') returning id`);
    await expect(as('admin', 'select public.add_lead_as_client($1)', [lead])).rejects.toThrow(/already exists/);
  });
});

describe('treatments on a visit', () => {
  it('cannot change once the report is submitted', async () => {
    await expect(as('operation', `update public.service_jobs set treatments = '{Termite treatment}' where id = $1`, [jobA])).rejects.toThrow(/treatments cannot change|permission denied/);
  });
});

describe('admin and visit reports', () => {
  it('may submit and then correct a report', async () => {
    const service = await one('admin', `insert into public.client_services (client_id, name) select client_id, 'Admin visit' from public.client_services limit 1 returning id`);
    const job = await one('admin', `insert into public.service_jobs (client_service_id, scheduled_date) values ($1, '2027-03-01') returning id`, [service]);
    const pco = await one('admin', 'select id from public.employees limit 1');
    await as('admin', `select public.submit_report($1, '2027-03-01', $2, 300)`, [job, pco]);
    await as('admin', `select public.submit_report($1, '2027-03-02', $2, 400)`, [job, pco]);
    expect(await one('admin', 'select status from public.service_jobs where id = $1', [job])).toBe('completed');
  });
});
