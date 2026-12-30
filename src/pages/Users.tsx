// Admin only: portal logins and their roles. PCOs are not logins.
import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTable } from '../data/liveTable';
import { APP_ROLES, roleLabel, type AppRole, type ProfileRow } from '../lib/roles';
import { passwordProblem, staffService } from '../services/staffService';
import { Badge, FormModal, Input, Row, Select, useRun } from '../ui';

const blank = { id: '', fullName: '', email: '', password: '', phone: '', role: 'sales' as AppRole, clientId: '' };

export default function Users() {
  const { userProfile } = useAuth();
  const clients = useTable('clients');
  const [users, setUsers] = useState<ProfileRow[]>([]);
  const [form, setForm] = useState<typeof blank | null>(null);
  const { run } = useRun();

  const load = useCallback(() => staffService.listUsers().then(setUsers).catch((e) => console.warn(e.message)), []);
  useEffect(() => void load(), [load]);

  const self = form?.id === userProfile?.id;
  const save = async () => {
    const f = form!;
    if (!f.id && passwordProblem(f.password)) throw new Error(passwordProblem(f.password)!);
    const clientId = f.role === 'client' ? f.clientId : undefined;
    if (f.id) {
      // Your own role cannot change, so it is not sent
      const access = self ? {} : { role: f.role, client_id: clientId ?? null };
      await staffService.updateUser(f.id, { full_name: f.fullName.trim(), phone: f.phone.trim() || null, ...access });
    } else {
      await staffService.createUser({ ...f, clientId });
    }
    await load();
  };
  const change = (key: keyof typeof blank) => (value: string) => setForm({ ...form!, [key]: value });

  return (
    <>
      <div className="toolbar">
        <button className="btn btn-primary" onClick={() => setForm(blank)}>Add user</button>
      </div>
      <div className="list">
        {users.map((u) => (
          <Row key={u.id} title={u.full_name} badge={<Badge tone={u.is_active ? 'completed' : 'danger'}>{u.is_active ? roleLabel(u.role) : 'Paused'}</Badge>} detail={u.email}>
            <button className="btn btn-sm btn-secondary" onClick={() => setForm({ id: u.id, fullName: u.full_name, email: u.email, password: '', phone: u.phone || '', role: u.role, clientId: u.client_id || '' })}>Edit</button>
            <button className="btn btn-sm btn-secondary" onClick={() => run(() => staffService.sendPasswordReset(u.email), 'Password email sent')}>Reset password</button>
            {u.id !== userProfile?.id && (
              <button className="btn btn-sm btn-secondary" onClick={() => run(async () => { await staffService.updateUser(u.id, { is_active: !u.is_active }); await load(); })}>
                {u.is_active ? 'Pause' : 'Restore'}
              </button>
            )}
          </Row>
        ))}
      </div>
      {form && (
        <FormModal title={form.id ? 'Edit user' : 'Add user'} onClose={() => setForm(null)} onSave={save}>
          <Input label="Name" value={form.fullName} onChange={change('fullName')} required />
          {!form.id && <Input label="Email" type="email" value={form.email} onChange={change('email')} required />}
          {!form.id && <Input label="Password" type="password" autoComplete="new-password" value={form.password} onChange={change('password')} required />}
          <Input label="Phone" value={form.phone} onChange={change('phone')} />
          <Select label="Role" value={form.role} disabled={self} onChange={change('role')} options={APP_ROLES.map((r) => [r.value, r.label])} />
          {form.role === 'client' && <Select label="Client" value={form.clientId} onChange={change('clientId')} options={clients.rows.map((c) => [c.id, c.name])} placeholder="Select a client" required />}
        </FormModal>
      )}
    </>
  );
}
