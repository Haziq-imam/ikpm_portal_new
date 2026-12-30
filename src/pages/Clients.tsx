import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTable } from '../data/liveTable';
import { ClientDetail } from '../features/clients/ClientDetail';
import { ClientForm } from '../features/clients/forms';
import { List, Page, Row } from '../ui';

export default function Clients() {
  const clients = useTable('clients');
  const sites = useTable('sites');
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const items = clients.rows.filter((c) => !q || [c.name, c.phone, c.code].some((v) => v.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name));
  const open = clients.rows.find((c) => c.id === params.get('open'));

  if (open) return <ClientDetail key={open.id} client={open} onBack={() => setParams({})} />;

  return (
    <Page title="Clients" line="Clients and their sites." action={<button className="btn btn-primary" onClick={() => setAdding(true)}>Add client</button>}>
      <div className="toolbar">
        <input className="form-input" type="search" placeholder="Search clients" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <List state={clients} count={items.length} empty="No clients yet.">
        {items.map((c) => (
          <Row
            key={c.id}
            title={c.name}
            detail={[
              `${c.code} · ${c.phone}${c.city ? ` · ${c.city}` : ''}`,
              sites.rows.some((s) => s.client_id === c.id) && `Sites: ${sites.rows.filter((s) => s.client_id === c.id).map((s) => s.name).join(', ')}`,
            ].filter(Boolean).join('\n')}
          >
            <button className="btn btn-sm btn-secondary" onClick={() => setParams({ open: c.id })}>View details</button>
          </Row>
        ))}
      </List>
      {adding && <ClientForm client={null} onClose={() => setAdding(false)} onCreated={(id) => setParams({ open: id })} />}
    </Page>
  );
}
