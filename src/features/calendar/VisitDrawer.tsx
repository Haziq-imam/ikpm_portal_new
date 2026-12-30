// One service visit from the calendar: the report and what happened.
import React, { useState } from 'react';
import { Modal } from '../../components/common/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { useTable } from '../../data/liveTable';
import type { ServiceJob } from '../../data/types';
import { money, showDay, showMoment, showTime } from '../../lib/dates';
import { Empty } from '../../ui';
import { ReportForm } from './ReportForm';
import { REPORT_FILES, Thumbs, ofCategory, savedFile } from './ReportFiles';

export const VisitDrawer: React.FC<{ job: ServiceJob; company: string; site: string; contact?: string; service: string; status: string; onClose: () => void }> = ({ job, company, site, contact, service, status, onClose }) => {
  const { role } = useAuth();
  const reports = useTable('service_reports');
  const costs = useTable('service_report_costs');
  const documents = useTable('documents');
  const employees = useTable('employees');
  const people = useTable('profiles');
  const [tab, setTab] = useState<'report' | 'history'>('report');
  const [editing, setEditing] = useState(false);

  const report = reports.rows.find((r) => r.job_id === job.id);
  // Operation and Admin write the report, and may correct it
  const canWrite = (role === 'operation' || role === 'admin') && report?.status !== 'verified';
  const cost = costs.rows.find((c) => c.report_id === report?.id);
  const nameOf = (id: string | null) => people.rows.find((p) => p.id === id)?.full_name ?? '—';
  const events = [
    { at: job.created_at, title: 'Aligned', detail: `${service} · ${showDay(job.scheduled_date)}`, by: job.created_by },
    ...(report ? [{ at: report.submitted_at, title: 'Report submitted', detail: `Service date ${showDay(report.service_date)}`, by: report.submitted_by }] : []),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <Modal isOpen onClose={onClose} title={site} maxWidth="420px">
      <span className={`badge tone-${job.status}`}>{status}</span>
      <div style={{ margin: '0.75rem 0 1rem' }}>
        <div className="cell-sub">{company}</div>
        <strong>{service}</strong>
        {contact && <div className="cell-sub">Contact: {contact}</div>}
        <div className="cell-sub">{[showDay(job.scheduled_date), showTime(job.scheduled_time)].filter(Boolean).join(' · ')}</div>
      </div>
      <div className="segments">
        {(['report', 'history'] as const).map((t) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </div>

      {tab === 'report' && (canWrite && (!report || editing) ? <ReportForm key={job.id} job={job} onSaved={() => setEditing(false)} /> : !report ? <Empty>No report yet.</Empty> : (
        <div className="facts">
          {canWrite && <button className="btn btn-sm btn-secondary" onClick={() => setEditing(true)}>Edit report</button>}
          <div><span>Service date</span>{showDay(report.service_date)}</div>
          <div><span>Submitted by</span>{nameOf(report.submitted_by)}, {showMoment(report.submitted_at)}</div>
          {cost && <div><span>PCO</span>{employees.rows.find((e) => e.id === cost.pco_id)?.name ?? '—'}</div>}
          {cost && <div><span>Costs</span>Petrol {money(cost.petrol_cost)} · other {money(cost.other_cost)} {cost.other_description}</div>}
          {REPORT_FILES.map((kind) => {
            const files = ofCategory(documents.rows.filter((d) => d.service_report_id === report.id), kind.category);
            return (
              <div key={kind.category}>
                <span>{kind.label}</span>
                {files.length ? <Thumbs files={files.map(savedFile)} /> : 'None'}
              </div>
            );
          })}
        </div>
      ))}

      {tab === 'history' && events.map((e) => (
        <div key={e.title} className="event">
          <div className="event-day">
            {new Date(e.at).toLocaleDateString('en-GB', { weekday: 'short' })}
            <strong>{new Date(e.at).getDate()}</strong>
            {new Date(e.at).toLocaleDateString('en-GB', { month: 'short' })}
          </div>
          <div className="event-body">
            <strong>{e.title}</strong>
            <div className="cell-sub">{e.detail}</div>
            <div className="cell-sub">{nameOf(e.by)} · {showMoment(e.at)}</div>
          </div>
        </div>
      ))}
    </Modal>
  );
};
