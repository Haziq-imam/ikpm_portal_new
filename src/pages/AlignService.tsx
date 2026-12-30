// Operation picks a branch, then one or more visit dates, each with its own treatments.
import React, { useRef, useState } from 'react';
import { useTable } from '../data/liveTable';
import { alignVisit, changeVisit } from '../data/api';
import { fromIso, showDay, showTime, today } from '../lib/dates';
import { visitLabel, visitTreatments } from '../lib/flow';
import { SiteModal, siteName } from '../features/clients/forms';
import { TreatmentPicker } from '../features/clients/TreatmentPicker';
import { CalendarPlus, Plus, User, X } from 'lucide-react';
import { Empty, FormModal, Input, Page, Select, useRun } from '../ui';

interface Visit { key: number; date: string; time: string; treatments: string[] }
const blank = (key: number): Visit => ({ key, date: key ? '' : today(), time: '', treatments: [] });

export default function AlignService() {
  const clients = useTable('clients');
  const services = useTable('client_services');
  const jobs = useTable('service_jobs');
  const sites = useTable('sites');
  const [clientId, setClientId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [addingSite, setAddingSite] = useState(false);
  const [visits, setVisits] = useState<Visit[]>(() => [blank(0)]);
  const nextKey = useRef(1);
  const [editing, setEditing] = useState<{ id: string; date: string; treatments: string[] } | null>(null);
  const { busy, run } = useRun();

  const clientSites = sites.rows.filter((s) => s.client_id === clientId);
  const site = clientSites.find((s) => s.id === siteId) ?? clientSites[0];
  const contact = [site?.contact_name, site?.contact_phone].filter(Boolean).join(' · ');
  const serviceOf = (id: string) => services.rows.find((s) => s.id === id);
  // A branch is visited once on a day, so more treatments join the visit already there
  const bookedOn = (date: string) => jobs.rows.find((j) => j.scheduled_date === date && site && serviceOf(j.client_service_id)?.site_id === site.id);
  const used = jobs.rows.flatMap((j) => j.treatments ?? []);
  const change = (key: number, patch: Partial<Visit>) => setVisits((all) => all.map((v) => (v.key === key ? { ...v, ...patch } : v)));
  const clear = () => setVisits([blank(0)]);
  const unique = (names: string[]) => names.filter((t, i) => names.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i);
  const ready = visits.every((v) => v.date && v.treatments.length);

  const align = async () => {
    // Two boxes with the same date are one visit
    const days = unique(visits.map((v) => v.date)).map((date) => {
      const same = visits.filter((v) => v.date === date);
      return { date, time: same.find((v) => v.time)?.time ?? '', treatments: unique(same.flatMap((v) => v.treatments)) };
    });
    // All dates are checked before anything is saved
    const closed = days.find((d) => bookedOn(d.date) && bookedOn(d.date)!.status !== 'aligned');
    if (closed) throw new Error(`The visit on ${showDay(closed.date)} already has its report. Choose another date.`);
    for (const d of days) {
      const booked = bookedOn(d.date);
      if (booked) await changeVisit(booked.id, { treatments: unique([...visitTreatments(booked, serviceOf(booked.client_service_id)), ...d.treatments]) });
      else await alignVisit({ clientId, siteId: site!.id, ...d });
    }
  };

  const upcoming = jobs.rows
    .filter((j) => j.status === 'aligned' && (!clientId || serviceOf(j.client_service_id)?.client_id === clientId))
    .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));

  const total = visits.reduce((n, v) => n + v.treatments.length, 0);
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

  return (
    <Page title="Align Service" line="Choose a client and branch, then each visit date with its treatments.">
      <div className="align-layout">
        <form
          className="align-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(align, visits.length > 1 ? 'Visits aligned' : 'Visit aligned')) clear();
          }}
        >
          <section className="panel">
            <header className="panel-head"><span className="step-no">1</span><h2>Client and branch</h2></header>
            <div className="grid-2">
              <Select label="Client" value={clientId} onChange={(id) => { setClientId(id); setSiteId(''); clear(); }} options={clients.rows.filter((c) => c.is_active).map((c) => [c.id, c.name])} placeholder="Select a client" required />
              {clientId && (
                <div className="site-pick">
                  <Select label="Site or branch" value={site?.id ?? ''} onChange={(id) => { setSiteId(id); clear(); }} options={clientSites.map((s) => [s.id, s.name] as [string, string])} placeholder={clientSites.length ? undefined : 'No site yet'} />
                  <button type="button" className="btn btn-secondary" onClick={() => setAddingSite(true)}><Plus size={14} /> Site</button>
                </div>
              )}
            </div>
            {site && <p className="contact-line"><User size={14} /> Contact person: <strong>{contact || 'not added'}</strong></p>}
          </section>

          <section className="panel">
            <header className="panel-head"><span className="step-no">2</span><h2>Visits and treatments</h2></header>
            {!site ? <p className="row-detail">{clientId ? 'Add a site or branch first.' : 'Select a client first.'}</p> : (
              <>
                {visits.map((v, i) => {
                  const booked = v.date ? bookedOn(v.date) : undefined;
                  return (
                    <div key={v.key} className="visit-box">
                      <div className="visit-head">
                        <strong>Visit {i + 1}</strong>
                        {visits.length > 1 && <button type="button" aria-label={`Remove visit ${i + 1}`} onClick={() => setVisits(visits.filter((x) => x.key !== v.key))}><X size={15} /></button>}
                      </div>
                      <div className="visit-body">
                        <div className="date-time">
                          <Input label="Visit date" type="date" value={v.date} onChange={(date) => change(v.key, { date })} required />
                          <Input label="Time (optional)" type="time" value={v.time} onChange={(time) => change(v.key, { time })} />
                        </div>
                        {booked && <div className="error-hint">This branch already has a visit on {showDay(v.date)}: {visitLabel(booked, serviceOf(booked.client_service_id))}. What you choose is added to it.</div>}
                        <TreatmentPicker value={v.treatments} onChange={(treatments) => change(v.key, { treatments })} used={used} />
                      </div>
                    </div>
                  );
                })}
                <button type="button" className="add-visit" onClick={() => setVisits([...visits, blank(nextKey.current++)])}><CalendarPlus size={16} /> Add another visit date</button>
                <footer className="align-foot">
                  <span>{count(visits.length, 'visit')} · {count(total, 'treatment')}</span>
                  <button type="submit" className="btn btn-primary" disabled={busy || !ready}>{visits.length > 1 ? `Align ${visits.length} visits` : 'Align visit'}</button>
                </footer>
              </>
            )}
          </section>
        </form>

        <section className="panel">
          <header className="panel-head"><h2>Upcoming visits</h2><span className="badge">{upcoming.length}</span></header>
          {jobs.error && <div className="error-hint">{jobs.error}</div>}
          {!upcoming.length && <Empty>{jobs.loading ? 'Loading…' : 'No aligned visits.'}</Empty>}
          {upcoming.map((j) => {
            const service = serviceOf(j.client_service_id);
            const day = fromIso(j.scheduled_date);
            return (
              <article key={j.id} className="upcoming">
                <div className="date-tile">
                  {day.toLocaleDateString('en-GB', { weekday: 'short' })}
                  <strong>{day.getDate()}</strong>
                  {day.toLocaleDateString('en-GB', { month: 'short' })}
                </div>
                <div className="upcoming-main">
                  <strong>{clients.rows.find((c) => c.id === service?.client_id)?.name}</strong>
                  <span className="cell-sub">{[siteName(sites.rows, service?.site_id), showTime(j.scheduled_time)].filter(Boolean).join(' · ')}</span>
                  <ul className="chosen">{visitTreatments(j, service).map((t) => <li key={t}>{t}</li>)}</ul>
                </div>
                <button className="btn btn-sm btn-secondary" onClick={() => setEditing({ id: j.id, date: j.scheduled_date, treatments: visitTreatments(j, service) })}>Change</button>
              </article>
            );
          })}
        </section>
      </div>
      {addingSite && <SiteModal clientId={clientId} onClose={() => setAddingSite(false)} onSaved={(s) => setSiteId(s.id)} />}
      {editing && (
        <FormModal
          title="Change visit"
          onClose={() => setEditing(null)}
          onSave={async () => {
            if (!editing.treatments.length) throw new Error('Keep at least one treatment.');
            await changeVisit(editing.id, { scheduled_date: editing.date, treatments: editing.treatments });
          }}
        >
          <Input label="Date" type="date" value={editing.date} onChange={(d) => setEditing({ ...editing, date: d })} required />
          <TreatmentPicker used={used} value={editing.treatments} onChange={(t) => setEditing({ ...editing, treatments: t })} />
        </FormModal>
      )}
    </Page>
  );
}
