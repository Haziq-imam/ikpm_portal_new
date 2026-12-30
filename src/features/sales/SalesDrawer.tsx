// One lead in My sales: what happens next, when, a note, and its history.
// Also used to add a new lead straight into My sales.
import React, { useState } from 'react';
import { Phone, User } from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { useTable } from '../../data/liveTable';
import { existingReport } from '../../lib/inspection';
import { addActivity, addLead, alignInspection, updateInspection, updateLead } from '../../data/api';
import type { Lead } from '../../data/types';
import { STEPS, phoneKey, stepOf, type StepKey } from '../../lib/flow';
import { isoDay } from '../../lib/dates';
import { Area, Input, useRun } from '../../ui';
import { History } from './History';
import { LeadFields, leadForm, leadValues } from './LeadFields';
import { LeadProposals } from './LeadProposals';

const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export const SalesDrawer: React.FC<{ lead: Lead | null; onClose: () => void }> = ({ lead, onClose }) => {
  const { userProfile } = useAuth();
  const inspections = useTable('inspections');
  const leads = useTable('leads');
  const { busy, run } = useRun();
  const due = lead?.next_at ? new Date(lead.next_at) : null;
  const [fields, setFields] = useState(() => leadForm(lead));
  const [editing, setEditing] = useState(!lead);
  const [step, setStep] = useState<StepKey>(lead ? stepOf(lead.stage) : 'follow_up');
  const [date, setDate] = useState(due ? isoDay(due) : '');
  const [time, setTime] = useState(due ? clock(due) : '');
  const [note, setNote] = useState(lead?.notes ?? '');
  const chosen = STEPS.find((s) => s.key === step)!;

  const save = async () => {
    const values = leadValues(fields);
    if (step !== 'quotation' && !date) throw new Error(`Choose the date: ${chosen.dateLabel.toLowerCase()}.`);
    if (!lead) {
      const same = leads.rows.find((l) => phoneKey(l.phone) === phoneKey(values.phone));
      if (same) throw new Error(`This number is already in ${same.owner_id ? 'My sales' : 'Leads'}: ${same.title}.`);
    }
    const next_at = date ? new Date(`${date}T${time || '09:00'}`).toISOString() : null;
    // A lead already inspected stays "inspected" while it sits in the Visit column
    const stage = lead && stepOf(lead.stage) === step ? lead.stage : chosen.stage;
    const patch = { ...values, stage, next_at, notes: note.trim() || null };
    const saved = lead ? await updateLead(lead.id, patch) : await addLead({ ...patch, owner_id: userProfile!.id });

    const moved = !lead ? `Added to My sales (${chosen.label})` : stepOf(lead.stage) !== step ? `Moved to ${chosen.label}` : chosen.label;
    await addActivity({ lead_id: saved.id, kind: step === 'follow_up' || step === 'meeting' ? step : 'note', outcome: moved, note: note.trim() || null, due_at: next_at });

    // The entomologist works from the inspection, so a visit keeps one up to date
    if (step === 'visit') {
      // One report for the site: a new date moves it, and it is never made twice
      const report = existingReport(inspections.rows, [saved.id], '');
      const when = { scheduled_date: date, scheduled_time: time || null };
      if (report?.status === 'needs_inspection') await updateInspection(report.id, when);
      else if (!report) await alignInspection({ lead_id: saved.id, address: saved.address, ...when });
    }
  };

  const submit = async () => {
    if (await run(save)) onClose();
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={lead ? lead.title : 'Add to my sales'}
      maxWidth="440px"
      footer={
        <button className="btn btn-primary wide" disabled={busy} onClick={submit}>{busy ? 'Saving…' : 'Save'}</button>
      }
    >
      {lead && !editing && (
        <div className="contact">
          <div><User size={14} /> {lead.contact_name || '—'}</div>
          <div><Phone size={14} /> <a href={`tel:${lead.phone}`}>{lead.phone}</a></div>
          {(lead.contacts ?? []).map((c, i) => (
            <div key={i}><User size={14} /> {[c.name, c.role].filter(Boolean).join(', ')} {c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>}</div>
          ))}
          <button type="button" className="link-btn" onClick={() => setEditing(true)}>Edit details</button>
        </div>
      )}
      {editing && <LeadFields value={fields} onChange={setFields} />}

      <div className="form-label">What next?</div>
      <div className="choice-grid">
        {STEPS.map((s) => (
          <button key={s.key} type="button" className={`choice ${s.key === step ? 'active' : ''}`} aria-pressed={s.key === step} onClick={() => setStep(s.key)}>{s.label}</button>
        ))}
      </div>
      <div className="date-time">
        <Input label={chosen.dateLabel} type="date" value={date} onChange={setDate} />
        <Input label="Time" type="time" value={time} onChange={setTime} />
      </div>
      {step === 'quotation' && (lead ? <LeadProposals lead={lead} /> : <p className="form-hint">Save first, then open the lead to prepare the proposal.</p>)}
      <Area label="Note" value={note} onChange={setNote} />
      {lead && (
        <>
          <button type="button" className="link-btn danger" disabled={busy} onClick={async () => { if (await run(async () => { await updateLead(lead.id, { stage: 'lost' }); await addActivity({ lead_id: lead.id, kind: 'note', outcome: 'Marked lost', note: note.trim() || null }); }, 'Marked lost')) onClose(); }}>
            Mark as lost
          </button>
          <History lead={lead} />
        </>
      )}
    </Modal>
  );
};
