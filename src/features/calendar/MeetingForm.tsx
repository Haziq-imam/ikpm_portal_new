// A meeting the entomologist or admin puts in the calendar. It is kept with the inspections, marked as a meeting.
import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { alignInspection, updateInspection } from '../../data/api';
import type { Inspection } from '../../data/types';
import { today } from '../../lib/dates';
import { Area, FormModal, Input, Select } from '../../ui';

export const MeetingForm: React.FC<{ edit?: Inspection; date?: string; onClose: () => void; onSaved?: (date: string) => void }> = ({ edit, date, onClose, onSaved }) => {
  const { userProfile, role } = useAuth();
  const [f, setF] = useState({
    name: edit?.client_name ?? '',
    person: edit?.contact_name ?? '',
    phone: edit?.contact_phone ?? '',
    address: edit?.address ?? '',
    date: edit?.scheduled_date ?? date ?? today(),
    time: edit?.scheduled_time?.slice(0, 5) ?? '',
    note: edit?.instructions ?? '',
    done: edit?.status === 'done' ? 'yes' : 'no',
  });
  const set = (key: keyof typeof f) => (value: string) => setF((old) => ({ ...old, [key]: value }));

  const save = async () => {
    if (!f.name.trim()) throw new Error('Enter who the meeting is with.');
    const details = {
      client_name: f.name.trim(),
      contact_name: f.person.trim() || null,
      contact_phone: f.phone.trim() || null,
      address: f.address.trim() || null,
      scheduled_date: f.date,
      scheduled_time: f.time || null,
      instructions: f.note.trim() || null,
    };
    if (edit) {
      const done = f.done === 'yes';
      await updateInspection(edit.id, { ...details, status: done ? 'done' : 'needs_inspection', completed_at: done ? edit.completed_at ?? new Date().toISOString() : null });
    } else {
      const { id } = await alignInspection({ ...details, findings: { kind: 'meeting' } });
      if (role === 'entomologist') await updateInspection(id, { inspector_id: userProfile!.id });
    }
    onSaved?.(f.date);
  };

  return (
    <FormModal title={edit ? 'Meeting' : 'New meeting'} onClose={onClose} onSave={save}>
      <Input label="Meeting with" value={f.name} onChange={set('name')} placeholder="Company or person" required />
      <div className="grid-2">
        <Input label="Contact person" value={f.person} onChange={set('person')} />
        <Input label="Phone" value={f.phone} onChange={set('phone')} inputMode="tel" />
      </div>
      <Input label="Place" value={f.address} onChange={set('address')} />
      <div className="date-time">
        <Input label="Meeting date" type="date" value={f.date} onChange={set('date')} required />
        <Input label="Time" type="time" value={f.time} onChange={set('time')} />
      </div>
      <Area label="Note" value={f.note} onChange={set('note')} />
      {edit && <Select label="Meeting done" value={f.done} onChange={set('done')} options={[['no', 'Not yet'], ['yes', 'Done']]} />}
    </FormModal>
  );
};
