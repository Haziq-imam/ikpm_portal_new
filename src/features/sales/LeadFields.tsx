// The editable details of a lead, shared by the pool drawer and My sales.
import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Lead } from '../../data/types';
import { Input, Select } from '../../ui';

export const leadForm = (l?: Lead | null) => ({
  title: l?.title ?? '',
  contact_name: l?.contact_name ?? '',
  phone: l?.phone ?? '',
  customer_type: l?.customer_type ?? 'company',
  email: l?.email ?? '',
  city: l?.city ?? '',
  area: l?.area ?? '',
  address: l?.address ?? '',
  source: l?.source ?? '',
  pests: l?.pest_issues.join(', ') ?? '',
  contacts: (l?.contacts ?? []).map((c) => ({ name: c.name ?? '', phone: c.phone ?? '', role: c.role ?? '' })),
});
export type LeadForm = ReturnType<typeof leadForm>;

export const leadValues = ({ pests, customer_type, contacts, ...f }: LeadForm) => {
  if (!f.title.trim() || !f.phone.trim()) throw new Error('Company and phone are required.');
  // A row left empty is not a person
  const people = contacts.map((c) => ({ name: c.name.trim(), phone: c.phone.trim(), role: c.role.trim() })).filter((c) => c.name || c.phone);
  return { ...f, contacts: people, customer_type: customer_type as Lead['customer_type'], pest_issues: pests.split(',').map((p) => p.trim()).filter(Boolean) };
};

export const LeadFields: React.FC<{ value: LeadForm; onChange: (v: LeadForm) => void }> = ({ value, onChange }) => {
  const [more, setMore] = useState(false);
  const set = (key: Exclude<keyof LeadForm, 'contacts'>) => (v: string) => onChange({ ...value, [key]: v });
  const setPerson = (i: number, key: 'name' | 'phone' | 'role') => (v: string) => onChange({ ...value, contacts: value.contacts.map((c, n) => (n === i ? { ...c, [key]: v } : c)) });
  return (
    <>
      <Input label="Company" value={value.title} onChange={set('title')} />
      <div className="grid-2">
        <Input label="Person" value={value.contact_name} onChange={set('contact_name')} placeholder="Right person" />
        <Input label="Phone" value={value.phone} onChange={set('phone')} inputMode="tel" />
      </div>
      {value.contacts.map((c, i) => (
        <fieldset key={i} className="site-box">
          <legend>Person {i + 2}</legend>
          <button type="button" className="icon-btn" aria-label={`Remove person ${i + 2}`} onClick={() => onChange({ ...value, contacts: value.contacts.filter((_, n) => n !== i) })}><Trash2 size={15} /></button>
          <div className="grid-2">
            <Input label="Name" value={c.name} onChange={setPerson(i, 'name')} />
            <Input label="Phone number" value={c.phone} onChange={setPerson(i, 'phone')} inputMode="tel" />
          </div>
          <Input label="Position" value={c.role} onChange={setPerson(i, 'role')} placeholder="Manager, Accounts…" />
        </fieldset>
      ))}
      <button type="button" className="btn btn-sm btn-secondary add-person" onClick={() => onChange({ ...value, contacts: [...value.contacts, { name: '', phone: '', role: '' }] })}><Plus size={14} /> Add contact person</button>
      <br />
      <button type="button" className="link-btn" onClick={() => setMore(!more)}>{more ? 'Fewer details' : 'More details'}</button>
      {more && (
        <>
          <Select label="Type" value={value.customer_type} onChange={set('customer_type')} options={[['company', 'Company'], ['individual', 'Individual']]} />
          <div className="grid-2">
            <Input label="Email" value={value.email} onChange={set('email')} type="email" />
            <Input label="Source" value={value.source} onChange={set('source')} />
            <Input label="City" value={value.city} onChange={set('city')} />
            <Input label="Area" value={value.area} onChange={set('area')} />
          </div>
          <Input label="Address" value={value.address} onChange={set('address')} />
          <Input label="Pests (comma separated)" value={value.pests} onChange={set('pests')} />
        </>
      )}
    </>
  );
};
