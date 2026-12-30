// A salesperson's private pipeline, as a board or a list.
import React, { useState } from 'react';
import { CalendarDays, FileText, Footprints, LayoutGrid, List as ListIcon, PhoneCall, Plus, Search, CalendarCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTable } from '../data/liveTable';
import type { Lead, LeadActivity } from '../data/types';
import { SalesDrawer } from '../features/sales/SalesDrawer';
import { STEPS, cameFrom, stepOf, type StepKey } from '../lib/flow';
import { addDays, isoDay, today } from '../lib/dates';
import { Empty, Page } from '../ui';

const ICONS = { follow_up: PhoneCall, meeting: CalendarCheck, visit: Footprints, quotation: FileText };
const DATES = { all: 'All dates', overdue: 'Overdue', today: 'Today', week: 'Next 7 days' };

const dueDay = (l: Lead) => (l.next_at ? isoDay(new Date(l.next_at)) : '');

const Due: React.FC<{ lead: Lead }> = ({ lead }) => {
  if (!lead.next_at) return null;
  const at = new Date(lead.next_at);
  const day = dueDay(lead);
  const when = day === today() ? 'Today' : at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return (
    <span className={`due ${at < new Date() && day !== today() ? 'late' : day === today() ? 'now' : ''}`}>
      <CalendarDays size={12} /> {when} · {at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
    </span>
  );
};

const From: React.FC<{ lead: Lead; history: LeadActivity[] }> = ({ lead, history }) => {
  const { from, tone, at, note } = cameFrom(lead, history);
  return (
    <span className="came">
      <span className={`tone-${tone}`}>{from === 'New' ? 'Added new' : `From ${from}`}</span>
      {at && ` · ${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`}
      {note && <span className="came-note">{note}</span>}
    </span>
  );
};

const Card: React.FC<{ lead: Lead; history: LeadActivity[]; onOpen: () => void }> = ({ lead, history, onOpen }) => (
  <button className="deal" onClick={onOpen}>
    <strong>{lead.title}</strong>
    <span className="cell-sub">{lead.contact_name || lead.phone}</span>
    <Due lead={lead} />
    <From lead={lead} history={history} />
  </button>
);

export default function MySales() {
  const { userProfile } = useAuth();
  const leads = useTable('leads');
  const converted = useTable('lead_conversions');
  const activities = useTable('lead_activities');
  const [query, setQuery] = useState('');
  const [when, setWhen] = useState<keyof typeof DATES>('all');
  const [chip, setChip] = useState<StepKey | 'all'>('all');
  const [view, setView] = useState<'board' | 'list'>('board');
  const [open, setOpen] = useState<Lead | 'new' | null>(null);

  const mine = leads.rows.filter((l) => l.owner_id === userProfile?.id && l.stage !== 'converted' && l.stage !== 'lost');
  const q = query.trim().toLowerCase();
  const found = mine
    .filter((l) => !q || [l.title, l.contact_name, l.phone].some((v) => v?.toLowerCase().includes(q)))
    .filter((l) => {
      const day = dueDay(l);
      if (when === 'all') return true;
      if (!day) return false;
      if (when === 'overdue') return day < today();
      return when === 'today' ? day === today() : day >= today() && day <= addDays(today(), 7);
    })
    .sort((a, b) => (a.next_at || '9999').localeCompare(b.next_at || '9999'));
  const columns = STEPS.filter((s) => chip === 'all' || s.key === chip);
  const shown = found.filter((l) => chip === 'all' || stepOf(l.stage) === chip);

  return (
    <Page
      title="My sales"
      line={`${userProfile?.full_name} — ${mine.length} in your private pipeline. Leads you add or move here are only visible to you.`}
      action={<button className="btn btn-primary" onClick={() => setOpen('new')}><Plus size={16} /> Add to my sales</button>}
    >
      <div className="filter-bar">
        <label className="search">
          <Search size={15} />
          <input placeholder="Search my sales…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <select className="form-select date-filter" aria-label="Dates" value={when} onChange={(e) => setWhen(e.target.value as keyof typeof DATES)}>
          {Object.entries(DATES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <span className="count">Showing <strong>{shown.length}</strong> of <strong>{mine.length}</strong></span>
        <div className="view-toggle">
          <button className={`tab-btn ${view === 'board' ? 'active' : ''}`} onClick={() => setView('board')}><LayoutGrid size={14} /> Board</button>
          <button className={`tab-btn ${view === 'list' ? 'active' : ''}`} onClick={() => setView('list')}><ListIcon size={14} /> List</button>
        </div>
      </div>
      <div className="tabs">
        <button className={`tab-btn ${chip === 'all' ? 'active' : ''}`} onClick={() => setChip('all')}>All <small>{found.length}</small></button>
        {STEPS.map((s) => (
          <button key={s.key} className={`tab-btn ${chip === s.key ? 'active' : ''}`} onClick={() => setChip(s.key)}>
            <i className={`dot tone-${s.tone}`} /> {s.label} <small>{found.filter((l) => stepOf(l.stage) === s.key).length}</small>
          </button>
        ))}
      </div>
      {leads.error && <div className="error-hint">{leads.error}</div>}

      {view === 'board' ? (
        <div className={`board ${columns.length === 1 ? 'one' : ''}`}>
          {columns.map((s) => {
            const Icon = ICONS[s.key];
            const items = found.filter((l) => stepOf(l.stage) === s.key);
            return (
              <section key={s.key} className="column" aria-label={s.label}>
                <header>
                  <span><i className={`dot tone-${s.tone}`} /> <Icon size={14} /> {s.label}</span>
                  <span className="badge">{items.length}</span>
                </header>
                <div className="column-body">
                  {items.map((l) => <Card key={l.id} lead={l} history={activities.rows} onOpen={() => setOpen(l)} />)}
                  {!items.length && <div className="column-empty">{s.empty}</div>}
                </div>
              </section>
            );
          })}
        </div>
      ) : !shown.length ? <Empty>Nothing here.</Empty> : (
        <div className="list">
          {shown.map((l) => {
            const step = STEPS.find((s) => s.key === stepOf(l.stage))!;
            return (
              <button key={l.id} className="deal wide-deal" onClick={() => setOpen(l)}>
                <strong>{l.title}</strong>
                <span className="cell-sub">{l.contact_name || '—'} · {l.phone}</span>
                <span className={`badge tone-${step.tone}`}>{step.label}</span>
                <Due lead={l} />
                <From lead={l} history={activities.rows} />
              </button>
            );
          })}
        </div>
      )}

      {converted.rows.length > 0 && (
        <p className="cell-sub" style={{ marginTop: '1rem' }}>Converted: {converted.rows.map((c) => c.title).join(', ')}</p>
      )}
      {open && <SalesDrawer key={open === 'new' ? 'new' : open.id} lead={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </Page>
  );
}
