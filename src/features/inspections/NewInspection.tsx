// A new inspection is typed in on its own: it is not tied to a lead or a client record.
// The same form corrects the details of one already saved.
import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useTable } from '../../data/liveTable';
import { alignInspection, updateInspection } from '../../data/api';
import type { Inspection } from '../../data/types';
import { INSPECTION_LABELS, existingReport, findingsOf, isMeeting } from '../../lib/inspection';
import { sameName } from '../../lib/flow';
import { showDay, today } from '../../lib/dates';
import { FormModal, Input, Select } from '../../ui';
import { useSubjects } from './subject';

export const NewInspection: React.FC<{ edit?: Inspection; date?: string; onClose: () => void; onCreated?: (id: string, date?: string) => void }> = ({ edit, date, onClose, onCreated }) => {
  const { userProfile, role } = useAuth();
  const people = useTable('profiles');
  const inspections = useTable('inspections');
  const subjectOf = useSubjects();
  const [f, setF] = useState({
    name: edit?.client_name ?? '',
    site: edit?.site ?? '',
    address: edit?.address ?? '',
    person: edit?.contact_name ?? '',
    phone: edit?.contact_phone ?? '',
    date: edit?.scheduled_date ?? date ?? today(),
    time: edit?.scheduled_time?.slice(0, 5) ?? '',
    inspector: edit?.inspector_id ?? '',
  });
  const set = (key: keyof typeof f) => (value: string) => setF((old) => ({ ...old, [key]: value }));
  const isAdmin = role === 'admin';

  // One report for each site: the same name and site opens the report already there
  const named = !edit && f.name.trim() ? inspections.rows.filter((i) => !isMeeting(i) && sameName(subjectOf(i).company, f.name)) : [];
  const existing = existingReport(named, named.map((i) => i.client_id ?? i.lead_id ?? ''), f.site);

  const save = async () => {
    if (!f.name.trim()) throw new Error('Enter the client name.');
    if (existing) return onCreated?.(existing.id);
    if (inspections.loading) throw new Error('Still loading the saved inspections. Try again in a moment.');
    const details = {
      client_name: f.name.trim(),
      site: f.site.trim() || null,
      address: f.address.trim() || null,
      contact_name: f.person.trim() || null,
      contact_phone: f.phone.trim() || null,
      scheduled_date: f.date,
      scheduled_time: f.time || null,
    };
    const id = edit ? edit.id : (await alignInspection(details)).id;
    if (edit) await updateInspection(id, details);
    const inspector = isAdmin ? f.inspector : edit ? '' : userProfile!.id;
    if (inspector) await updateInspection(id, { inspector_id: inspector });
    onCreated?.(id, f.date);
  };

  return (
    <FormModal title={edit ? 'Edit details' : 'New inspection'} onClose={onClose} onSave={save} saveLabel={existing ? 'Open this report' : 'Save'}>
      <Input label="Client name" value={f.name} onChange={set('name')} required />
      <Input label="Site or branch" value={f.site} onChange={set('site')} placeholder="Head Office, Factory, Warehouse…" />
      {existing && (
        <div className="error-hint">
          This site already has a report ({INSPECTION_LABELS[existing.status]}, {showDay(existing.scheduled_date)}, {findingsOf(existing).length} findings). Open it to carry on.
        </div>
      )}
      <Input label="Address" value={f.address} onChange={set('address')} />
      <div className="grid-2">
        <Input label="Contact person" value={f.person} onChange={set('person')} />
        <Input label="Phone" value={f.phone} onChange={set('phone')} inputMode="tel" />
      </div>
      <div className="date-time">
        <Input label="Visit date" type="date" value={f.date} onChange={set('date')} required />
        <Input label="Time" type="time" value={f.time} onChange={set('time')} />
      </div>
      {isAdmin && <Select label="Entomologist" value={f.inspector} onChange={set('inspector')} options={people.rows.filter((p) => p.role === 'entomologist' && p.is_active).map((p) => [p.id, p.full_name])} placeholder="Choose later" />}
    </FormModal>
  );
};
