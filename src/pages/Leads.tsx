// The shared lead list. Everyone in Sales sees a lead until someone moves it into their sales.
import React, { useRef, useState } from 'react';
import { Building2, Search, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTable } from '../data/liveTable';
import { importLeads } from '../data/api';
import type { Lead } from '../data/types';
import { PoolDrawer } from '../features/sales/PoolDrawer';
import { leadsFromCsv } from '../lib/csv';
import { phoneKey } from '../lib/flow';
import { Badge, Empty, Page, useRun } from '../ui';

const STEP = 60;

export default function Leads() {
  const { role } = useAuth();
  const leads = useTable('leads');
  const people = useTable('profiles');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(STEP);
  const [open, setOpen] = useState<Lead | 'new' | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const { busy, run } = useRun();
  const isAdmin = role === 'admin';

  // Sales sees unowned leads here; the admin sees every lead and who has it
  const pool = leads.rows
    .filter((l) => l.stage !== 'converted' && (isAdmin || (!l.owner_id && l.stage !== 'lost')))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const q = query.trim().toLowerCase();
  const found = q ? pool.filter((l) => [l.title, l.contact_name, l.phone, l.city, l.area, l.address, ...(l.contacts ?? []).flatMap((c) => [c.name, c.phone])].some((v) => v?.toLowerCase().includes(q))) : pool;
  const shown = found.slice(0, limit);
  const owner = (id: string | null) => people.rows.find((p) => p.id === id)?.full_name;

  const upload = (chosen: File) =>
    run(async () => {
      const { leads: rows, skipped } = leadsFromCsv(await chosen.text(), chosen.name.replace(/\.csv$/i, ''));
      const known = new Set(leads.rows.map((l) => phoneKey(l.phone)));
      const fresh = rows.filter((l) => !known.has(phoneKey(l.phone)) && known.add(phoneKey(l.phone)));
      await importLeads(fresh);
      const left = skipped + rows.length - fresh.length;
      if (left) window.alert(`${fresh.length} leads imported. ${left} rows skipped (no company or phone, or the number is already here).`);
    }, 'Import finished');

  return (
    <Page
      title="Leads"
      line={isAdmin ? `${pool.length.toLocaleString()} leads, shared and owned.` : `${pool.length.toLocaleString()} in the shared pool. Everyone can see these until someone moves a lead into their sales.`}
      action={isAdmin && (
        <div className="chip-row">
          <button className="btn btn-secondary" disabled={busy} onClick={() => file.current?.click()}><Upload size={16} /> {busy ? 'Importing…' : 'Import CSV'}</button>
          <button className="btn btn-primary" onClick={() => setOpen('new')}>Add lead</button>
          <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const chosen = e.target.files?.[0]; e.target.value = ''; if (chosen) void upload(chosen); }} />
        </div>
      )}
    >
      <div className="filter-bar">
        <label className="search">
          <Search size={15} />
          <input placeholder={isAdmin ? 'Search leads…' : 'Search shared leads…'} value={query} onChange={(e) => { setQuery(e.target.value); setLimit(STEP); }} />
        </label>
        <span className="count">Showing <strong>{shown.length}</strong> of <strong>{found.length.toLocaleString()}</strong></span>
      </div>
      {leads.error && <div className="error-hint">{leads.error}</div>}
      {!found.length ? <Empty>{leads.loading ? 'Loading…' : q ? 'No match.' : 'No leads in the pool.'}</Empty> : (
        <div className="lead-table table-wrap">
          <table>
            <thead><tr><th>#</th><th>Company</th><th>Person</th><th>Phone</th><th>City</th><th>Address</th><th>{isAdmin ? 'Owner' : 'Source'}</th></tr></thead>
            <tbody>
              {shown.map((l, i) => (
                <tr key={l.id} tabIndex={0} onClick={() => setOpen(l)} onKeyDown={(e) => e.key === 'Enter' && setOpen(l)}>
                  <td className="muted">{i + 1}</td>
                  <td><span className="company"><span className="avatar"><Building2 size={13} /></span>{l.title}</span></td>
                  <td>{l.contact_name || '—'}</td>
                  <td className="phone">{l.phone}</td>
                  <td>{l.city || '—'}{l.area && <div className="cell-sub">{l.area}</div>}</td>
                  <td className="clip" title={l.address ?? ''}>{l.address || '—'}</td>
                  <td>{isAdmin ? (l.owner_id ? owner(l.owner_id) : <Badge>Shared</Badge>) : l.source || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {shown.length < found.length && <button className="btn btn-secondary wide" style={{ marginTop: 12 }} onClick={() => setLimit(limit + STEP)}>Show more</button>}
      {open && <PoolDrawer key={open === 'new' ? 'new' : open.id} lead={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </Page>
  );
}
