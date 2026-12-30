import React, { useState } from 'react';
import { useTable } from '../data/liveTable';
import { saveEmployee } from '../data/api';
import { showDay, today } from '../lib/dates';
import { Badge, FormModal, Input, List, Page, Row, Select } from '../ui';
import Users from './Users';

const blank = { id: '', name: '', phone: '', cnic: '', joining: today(), status: 'active' };

export default function Employees() {
  const employees = useTable('employees');
  const secrets = useTable('employee_private');
  const [tab, setTab] = useState<'pcos' | 'users'>('pcos');
  const [form, setForm] = useState<typeof blank | null>(null);
  const change = (key: keyof typeof blank) => (value: string) => setForm({ ...form!, [key]: value });
  const items = [...employees.rows].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Page
      title="Employees"
      line="PCOs, and the people who can sign in."
      action={tab === 'pcos' && <button className="btn btn-primary" onClick={() => setForm(blank)}>Add PCO</button>}
    >
      <div className="tabs">
        <button className={`tab-btn ${tab === 'pcos' ? 'active' : ''}`} onClick={() => setTab('pcos')}>PCOs</button>
        <button className={`tab-btn ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>Users</button>
      </div>
      {tab === 'users' ? <Users /> : (
        <List state={employees} count={items.length} empty="No PCOs yet.">
          {items.map((e) => {
            const cnic = secrets.rows.find((s) => s.employee_id === e.id)?.cnic || '';
            return (
              <Row key={e.id} title={e.name} badge={<Badge tone={e.is_active ? 'completed' : 'danger'}>{e.is_active ? 'Active' : 'Inactive'}</Badge>} detail={[e.phone, cnic && `CNIC ${cnic}`, e.joining_date && `Joined ${showDay(e.joining_date)}`].filter(Boolean).join(' · ')}>
                <button className="btn btn-sm btn-secondary" onClick={() => setForm({ id: e.id, name: e.name, phone: e.phone || '', cnic, joining: e.joining_date || '', status: e.is_active ? 'active' : 'inactive' })}>Edit</button>
              </Row>
            );
          })}
        </List>
      )}
      {form && (
        <FormModal
          title={form.id ? 'Edit PCO' : 'Add PCO'}
          onClose={() => setForm(null)}
          onSave={() => saveEmployee({ id: form.id || undefined, name: form.name, phone: form.phone || null, joining_date: form.joining || null, is_active: form.status === 'active', cnic: form.cnic })}
        >
          <Input label="Name" value={form.name} onChange={change('name')} required />
          <Input label="Phone" value={form.phone} onChange={change('phone')} />
          <Input label="CNIC" value={form.cnic} onChange={change('cnic')} placeholder="42101-1234567-1" />
          <Input label="Joining date" type="date" value={form.joining} onChange={change('joining')} />
          <Select label="Status" value={form.status} onChange={change('status')} options={[['active', 'Active'], ['inactive', 'Inactive']]} />
        </FormModal>
      )}
    </Page>
  );
}
