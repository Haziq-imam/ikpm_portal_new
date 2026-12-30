// Everything about one client: contacts, sites, visits month by month, and inspections.
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { inspectionsPath } from '../../lib/pages';
import { ArrowLeft } from 'lucide-react';
import { useTable } from '../../data/liveTable';
import type { Client, JobStatus, Site } from '../../data/types';
import { JOB_LABELS, visitLabel } from '../../lib/flow';
import { INSPECTION_LABELS, findingsOf, openGaps } from '../../lib/inspection';
import { showDay, today } from '../../lib/dates';
import { Badge, Empty, Input, Row } from '../../ui';
import { ClientForm, MAIN_SITE, SiteModal, siteName } from './forms';

export const ClientDetail: React.FC<{ client: Client; onBack: () => void }> = ({ client, onBack }) => {
  const allSites = useTable('sites');
  const allServices = useTable('client_services');
  const jobs = useTable('service_jobs');
  const inspections = useTable('inspections');
  const leads = useTable('leads');
  const people = useTable('profiles');
  const navigate = useNavigate();
  const { role } = useAuth();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [editing, setEditing] = useState(false);
  const [site, setSite] = useState<Site | 'new' | null>(null);

  const sites = allSites.rows.filter((s) => s.client_id === client.id);
  const services = allServices.rows.filter((s) => s.client_id === client.id);
  const visits = jobs.rows.filter((j) => services.some((s) => s.id === j.client_service_id));
  const inMonth = visits.filter((j) => j.scheduled_date.startsWith(month));
  // Inspections done while this client was still a lead belong here too
  const wasLead = leads.rows.filter((l) => l.client_id === client.id).map((l) => l.id);
  const others = leads.rows.filter((l) => l.client_id === client.id).flatMap((l) => l.contacts ?? []);
  const checks = inspections.rows
    .filter((i) => i.client_id === client.id || (i.lead_id && wasLead.includes(i.lead_id)))
    .sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date));
  const count = (status: JobStatus) => inMonth.filter((j) => j.status === status).length;

  return (
    <>
      <button className="link-btn" onClick={onBack}><ArrowLeft size={14} /> All clients</button>
      <header className="page-head">
        <div>
          <h1>{client.name}</h1>
          <p>{[client.code, client.contact_name, client.phone, client.email, client.address, client.city].filter(Boolean).join(' · ')}</p>
        </div>
        <button className="btn btn-secondary" onClick={() => setEditing(true)}>Edit client</button>
      </header>

      {others.length > 0 && <p className="row-detail">Other contacts: {others.map((c) => [c.name, c.role, c.phone].filter(Boolean).join(' · ')).join('; ')}</p>}

      <div className="section-head">
        <h2>Sites and branches</h2>
        <button className="btn btn-sm btn-secondary" onClick={() => setSite('new')}>Add site</button>
      </div>
      {!sites.length && <Empty>No sites yet. Add the {MAIN_SITE.toLowerCase()} before aligning a visit.</Empty>}
      <div className="list">
        {sites.map((s) => (
          <Row
            key={s.id}
            title={s.name}
            detail={[
              `Contact: ${[s.contact_name, s.contact_phone].filter(Boolean).join(' · ') || 'not added'}`,
              [s.address, s.city].filter(Boolean).join(', '),
            ].filter(Boolean).join('\n')}
          >
            <button className="btn btn-sm btn-secondary" onClick={() => setSite(s)}>Edit</button>
          </Row>
        ))}
      </div>

      <div className="section-head">
        <h2>Visits</h2>
      </div>
      <div className="toolbar">
        <Input label="Month" type="month" value={month} onChange={setMonth} />
        <div className="chip-row">
          {(['aligned', 'completed'] as const).map((s) => <Badge key={s} tone={s}>{JOB_LABELS[s]}: {count(s)}</Badge>)}
          <Badge>Completed in total: {visits.filter((j) => j.status === 'completed').length}</Badge>
        </div>
      </div>
      {!inMonth.length && <Empty>No visits this month.</Empty>}
      <div className="list">
        {[...inMonth].sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date)).map((j) => {
          const service = services.find((s) => s.id === j.client_service_id);
          return (
            <Row
              key={j.id}
              title={`${showDay(j.scheduled_date)} · ${siteName(sites, service?.site_id)}`}
              badge={<Badge tone={j.status}>{JOB_LABELS[j.status]}</Badge>}
              detail={visitLabel(j, service)}
            />
          );
        })}
      </div>

      <div className="section-head">
        <h2>Inspections</h2>
      </div>
      {!checks.length && <Empty>No inspections yet.</Empty>}
      <div className="list">
        {checks.map((i) => {
          const found = findingsOf(i);
          return (
            <Row
              key={i.id}
              title={i.site || MAIN_SITE}
              badge={<Badge tone={i.status}>{INSPECTION_LABELS[i.status]}</Badge>}
              detail={[showDay(i.scheduled_date), people.rows.find((p) => p.id === i.inspector_id)?.full_name, `${found.length} findings, ${openGaps(found)} open`].filter(Boolean).join(' · ')}
            >
              <button className="btn btn-sm btn-secondary" onClick={() => navigate(`${inspectionsPath(role)}?open=${i.id}`)}>Open</button>
            </Row>
          );
        })}
      </div>

      {editing && <ClientForm client={client} onClose={() => setEditing(false)} />}
      {site && <SiteModal clientId={client.id} site={site === 'new' ? undefined : site} onClose={() => setSite(null)} />}
    </>
  );
};
