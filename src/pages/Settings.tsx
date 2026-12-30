import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTable } from '../data/liveTable';
import { CompanyProfileForm } from '../features/settings/CompanyProfileForm';
import { TemplatesForm } from '../features/settings/TemplatesForm';
import { PAGES, ROLE_PAGES } from '../lib/pages';
import { APP_ROLES } from '../lib/roles';
import { showMoment } from '../lib/dates';
import { List, Page, Row } from '../ui';

const TABS = [['company', 'Company'], ['templates', 'Templates'], ['preview', 'Preview as role'], ['audit', 'Audit trail']] as const;

function PreviewAsRole() {
  const { previewRole, setPreviewRole } = useAuth();
  return (
    <div className="card table-wrap">
      <table className="data-table">
        <thead><tr><th>Role</th><th>Pages</th><th /></tr></thead>
        <tbody>
          {APP_ROLES.map((r) => (
            <tr key={r.value}>
              <td><strong>{r.label}</strong></td>
              <td>{ROLE_PAGES[r.value].map((k) => PAGES[k]).join(', ')}</td>
              <td>
                {r.value !== 'admin' && (
                  <button className="btn btn-sm btn-secondary" disabled={previewRole === r.value} onClick={() => setPreviewRole(r.value)}>Preview</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="form-hint">Preview changes the pages shown. The database still treats you as Admin.</p>
    </div>
  );
}

function AuditTrail() {
  const logs = useTable('audit_logs');
  const people = useTable('profiles');
  const items = [...logs.rows].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200);
  return (
    <List state={logs} count={items.length} empty="Nothing recorded yet.">
      {items.map((l) => <Row key={l.id} title={`${l.action} · ${l.table_name}`} detail={`${people.rows.find((p) => p.id === l.actor_id)?.full_name ?? 'Server'} · ${showMoment(l.at)}`} />)}
    </List>
  );
}

export default function Settings() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('company');
  return (
    <Page title="Settings" line="Company details, wording and access.">
      <div className="tabs">
        {TABS.map(([key, label]) => <button key={key} className={`tab-btn ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>{label}</button>)}
      </div>
      {tab === 'company' && <CompanyProfileForm />}
      {tab === 'templates' && <TemplatesForm />}
      {tab === 'preview' && <PreviewAsRole />}
      {tab === 'audit' && <AuditTrail />}
    </Page>
  );
}
