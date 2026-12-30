// Adding and editing a client and its sites (branches).
import React, { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { addClient, addLeadAsClient, addSite, updateClient, updateLead, updateSite } from '../../data/api';
import { useTable } from '../../data/liveTable';
import type { Client, Lead, Site } from '../../data/types';
import { FormModal, Input, Select } from '../../ui';

/** Every client's first site. Older records with no site are shown under this name. */
export const MAIN_SITE = 'Head Office';
export const siteName = (sites: Site[], id: string | null | undefined) => sites.find((s) => s.id === id)?.name ?? MAIN_SITE;

const blankSite = { name: '', address: '', city: '', contact_name: '', contact_phone: '' };
type SiteValues = typeof blankSite;

const SiteFields: React.FC<{ value: SiteValues; onChange: (v: SiteValues) => void }> = ({ value, onChange }) => {
  const set = (key: keyof SiteValues) => (v: string) => onChange({ ...value, [key]: v });
  return (
    <>
      <Input label="Site or branch name" value={value.name} onChange={set('name')} required placeholder="Factory, Gulshan branch…" />
      <div className="grid-2">
        <Input label="Site contact person" value={value.contact_name} onChange={set('contact_name')} />
        <Input label="Site contact phone" value={value.contact_phone} onChange={set('contact_phone')} inputMode="tel" />
        <Input label="Site address" value={value.address} onChange={set('address')} />
        <Input label="Site city" value={value.city} onChange={set('city')} />
      </div>
    </>
  );
};

export const SiteModal: React.FC<{ clientId: string; site?: Site; onClose: () => void; onSaved?: (site: Site) => void }> = ({ clientId, site, onClose, onSaved }) => {
  const [f, setF] = useState<SiteValues>(() =>
    site ? { name: site.name, address: site.address ?? '', city: site.city ?? '', contact_name: site.contact_name ?? '', contact_phone: site.contact_phone ?? '' } : blankSite
  );
  return (
    <FormModal
      title={site ? 'Edit site' : 'Add site or branch'}
      onClose={onClose}
      onSave={async () => {
        const saved = site ? await updateSite(site.id, f) : await addSite({ ...f, client_id: clientId });
        onSaved?.(saved);
      }}
    >
      <SiteFields value={f} onChange={setF} />
    </FormModal>
  );
};

// The address lives on the client's sites
const blank = { customer_type: 'company', name: '', contact_name: '', phone: '', email: '' };

/** What the form starts with when a lead becomes a client: its head office, then its branches. */
function fromLead(lead: Lead) {
  const head = { key: 0, name: MAIN_SITE, address: lead.address ?? '', city: lead.city ?? '', contact_name: lead.contact_name ?? '', contact_phone: lead.phone };
  const branches = (lead.branches ?? []).map((b, i) => ({ key: i + 1, name: b.name?.trim() || `Branch ${i + 1}`, address: b.address ?? '', city: b.city ?? '', contact_name: b.contactName ?? '', contact_phone: b.contactPhone ?? '' }));
  return {
    fields: { customer_type: lead.customer_type || 'company', name: lead.title, contact_name: lead.contact_name ?? '', phone: lead.phone, email: lead.email ?? '' },
    // A branch already called Head Office is the head office
    sites: branches.some((b) => b.name.toLowerCase() === MAIN_SITE.toLowerCase()) ? branches : [head, ...branches],
  };
}

export const ClientForm: React.FC<{ client: Client | null; lead?: Lead; onClose: () => void; onCreated?: (id: string) => void }> = ({ client, lead, onClose, onCreated }) => {
  const leads = useTable('leads');
  const open = leads.rows.filter((l) => l.stage !== 'converted' && l.stage !== 'lost');
  const [leadId, setLeadId] = useState(lead?.id ?? '');
  const [f, setF] = useState(() => (lead ? fromLead(lead).fields : client ? (Object.fromEntries(Object.keys(blank).map((k) => [k, (client as any)[k] || ''])) as typeof blank) : blank));
  // A new client always starts with one site
  const firstSite = () => [{ ...blankSite, name: MAIN_SITE, key: 0 }];
  const [sites, setSites] = useState<(SiteValues & { key: number })[]>(() => (lead ? fromLead(lead).sites : firstSite()));
  const chooseLead = (id: string) => {
    const picked = open.find((l) => l.id === id);
    const start = picked ? fromLead(picked) : { fields: blank, sites: firstSite() };
    setLeadId(id);
    setF(start.fields);
    setSites(start.sites);
  };
  const set = (key: keyof typeof blank) => (value: string) => setF({ ...f, [key]: value });
  const fields = { ...f, customer_type: f.customer_type as Client['customer_type'] };
  // Kept so that saving again after a failed site does not add the client twice
  const created = useRef('');
  const saved = useRef(new Set<number>());

  const save = async () => {
    if (client) return updateClient(client.id, fields);
    if (leadId) {
      // The lead takes what is on the form, then the database makes the client and its sites in one step
      await updateLead(leadId, {
        customer_type: fields.customer_type,
        title: f.name,
        contact_name: f.contact_name,
        phone: f.phone,
        email: f.email || null,
        address: sites[0].address,
        city: sites[0].city,
        branches: sites.map((s) => ({ name: s.name, address: s.address, city: s.city, contactName: s.contact_name || f.contact_name, contactPhone: s.contact_phone || f.phone })),
      });
      const id = await addLeadAsClient(leadId);
      return onCreated?.(id);
    }
    if (created.current) await updateClient(created.current, fields);
    else created.current = (await addClient({ ...fields, address: sites[0].address, city: sites[0].city })).id;
    for (const { key, ...site } of sites) {
      if (saved.current.has(key)) continue;
      // A site with no contact of its own uses the client's
      await addSite({ ...site, contact_name: site.contact_name || f.contact_name, contact_phone: site.contact_phone || f.phone, client_id: created.current });
      saved.current.add(key);
    }
    onCreated?.(created.current);
  };

  return (
    <FormModal title={client ? 'Edit client' : lead ? 'Turn lead into client' : 'Add client'} onClose={onClose} onSave={save}>
      {!client && !lead && open.length > 0 && (
        <Select label="From a lead (optional)" value={leadId} onChange={chooseLead} options={open.map((l) => [l.id, `${l.title} · ${l.phone}`])} placeholder="No, a new client" />
      )}
      <Select label="Type" value={f.customer_type} onChange={set('customer_type')} options={[['company', 'Company'], ['individual', 'Individual']]} />
      <Input label="Client name" value={f.name} onChange={set('name')} required />
      <div className="grid-2">
        <Input label="Contact person" value={f.contact_name} onChange={set('contact_name')} />
        <Input label="Phone" value={f.phone} onChange={set('phone')} required inputMode="tel" />
        <Input label="Email" value={f.email} onChange={set('email')} type="email" />
      </div>
      {!client && (
        <>
          {sites.map((site, i) => (
            <fieldset key={site.key} className="site-box">
              <legend>{i ? `Site ${i + 1}` : 'First site'}</legend>
              {i > 0 && <button type="button" className="icon-btn" aria-label={`Remove site ${i + 1}`} onClick={() => setSites(sites.filter((s) => s.key !== site.key))}><Trash2 size={15} /></button>}
              <SiteFields value={site} onChange={(v) => setSites(sites.map((s) => (s.key === site.key ? { ...v, key: site.key } : s)))} />
            </fieldset>
          ))}
          <button type="button" className="btn btn-secondary wide" onClick={() => setSites([...sites, { ...blankSite, key: Date.now() }])}><Plus size={14} /> Add another site or branch</button>
        </>
      )}
    </FormModal>
  );
};
