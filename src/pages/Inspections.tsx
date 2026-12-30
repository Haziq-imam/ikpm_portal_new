// Every inspection, with how many findings it has and how many are still open.
import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Plus, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTable } from '../data/liveTable';
import { INSPECTION_LABELS, findingsOf, isMeeting, openGaps } from '../lib/inspection';
import { showDay } from '../lib/dates';
import { InspectionDetail } from '../features/inspections/InspectionDetail';
import { NewInspection } from '../features/inspections/NewInspection';
import { useSubjects } from '../features/inspections/subject';
import { Badge, Empty, Page } from '../ui';

export default function Inspections() {
  const { role } = useAuth();
  const inspections = useTable('inspections');
  const subjectOf = useSubjects();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);

  const open = inspections.rows.find((i) => i.id === params.get('open'));
  if (open) return <InspectionDetail key={open.id} inspection={open} onBack={() => setParams({})} />;

  const q = query.trim().toLowerCase();
  const rows = inspections.rows
    .filter((i) => !isMeeting(i))
    .map((i) => ({ inspection: i, ...subjectOf(i), items: findingsOf(i) }))
    .filter((r) => !q || `${r.company} ${r.site}`.toLowerCase().includes(q))
    // Waiting ones first, then the newest
    .sort((a, b) => Number(a.inspection.status === 'done') - Number(b.inspection.status === 'done') || b.inspection.scheduled_date.localeCompare(a.inspection.scheduled_date));

  return (
    <Page
      title="Inspections"
      line={role === 'admin' ? 'Give inspections and follow their findings.' : 'Admin requests show as Needs inspection. Open a row to work findings, or create your own.'}
      action={<button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> New inspection</button>}
    >
      <div className="filter-bar">
        <label className="search">
          <Search size={15} />
          <input placeholder="Search by company or site…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      {inspections.error && <div className="error-hint">{inspections.error}</div>}
      {!rows.length ? <Empty>{inspections.loading ? 'Loading…' : 'No inspections yet.'}</Empty> : (
        <div className="lead-table table-wrap">
          <table>
            <thead><tr><th>Company</th><th>Site</th><th>Status</th><th>Visit by</th><th>Findings</th><th>Gaps</th></tr></thead>
            <tbody>
              {rows.map(({ inspection, company, site, items }) => {
                const gaps = openGaps(items);
                const show = () => setParams({ open: inspection.id });
                return (
                  <tr key={inspection.id} tabIndex={0} onClick={show} onKeyDown={(e) => e.key === 'Enter' && show()}>
                    <td><span className="company"><span className="avatar"><Building2 size={13} /></span>{company}</span></td>
                    <td>{site}</td>
                    <td><Badge tone={inspection.status}>{inspection.status === 'done' ? 'Completed' : INSPECTION_LABELS[inspection.status]}</Badge></td>
                    <td className="muted">{showDay(inspection.scheduled_date)}</td>
                    <td className="muted">{items.length}</td>
                    <td>{gaps ? <Badge tone="danger">{gaps} open</Badge> : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {adding && <NewInspection onClose={() => setAdding(false)} onCreated={(id) => setParams({ open: id })} />}
    </Page>
  );
}
