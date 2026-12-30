import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTable } from '../../data/liveTable';
import { saveProposal, updateLead } from '../../data/api';
import type { Lead, Proposal } from '../../data/types';
import { money, showDay, today } from '../../lib/dates';
import type { ProposalDoc } from '../../lib/proposalDoc';
import { DEFAULT_EXCLUSIONS, SERVICE_PLAN_PRESETS, planFromPreset, planPricing, tenureEnd, type ServicePlanPreset } from '../../lib/proposalPlan';
import { normalizePakistaniPhone } from '../../lib/formatters';
import { documentTemplates } from '../../services/documentTemplates';
import { Area, Badge, FormModal, Input, Select, useRun } from '../../ui';

const STATUS: Record<Proposal['status'], string> = { draft: 'Draft', sent: 'Sent', accepted: 'Accepted', declined: 'Declined' };

/** The saved details plus what the row itself holds: what the PDF draws. */
const toDoc = (p: Proposal): ProposalDoc => ({ ...(p.details as unknown as ProposalDoc), id: p.code, status: p.status === 'sent' ? 'sent_to_client' : p.status, createdAt: p.created_at, totalAmount: Number(p.total_amount) });

const ProposalForm: React.FC<{ proposal: Proposal | null; lead: Lead; onClose: () => void }> = ({ proposal, lead, onClose }) => {
  const { userProfile } = useAuth();
  const old = proposal?.details as unknown as ProposalDoc | undefined;
  const [preset, setPreset] = useState<ServicePlanPreset>(old?.servicePlanPreset || 'general_ipm');
  const [rows, setRows] = useState(old?.servicePlan || planFromPreset('general_ipm'));
  const [f, setF] = useState({
    rate: String(old?.monthlyRate ?? ''),
    taxMode: old?.taxMode || 'exclusive',
    tax: String(old?.taxPercent ?? 13),
    months: String(old?.tenureMonths ?? 12),
    start: old?.tenureStart || today(),
    discount: String(old?.discountPercent ?? 0),
    attention: old?.attentionTo?.name || '',
    cover: old?.coverLetter ?? documentTemplates.get().coverLetter,
  });
  const set = (key: keyof typeof f) => (value: string) => setF({ ...f, [key]: value });
  const pricing = planPricing({ monthlyRate: Number(f.rate) || 0, taxMode: f.taxMode as 'exclusive', taxPercent: Number(f.tax) || 0, tenureMonths: Number(f.months) || 1, discountPercent: Number(f.discount) || 0 });

  const save = async () => {
    const templates = documentTemplates.get();
    const details: Partial<ProposalDoc> = {
      revisionNumber: proposal ? (old?.revisionNumber || 0) + 1 : 0,
      customerType: lead.customer_type,
      customerId: lead.id,
      customerName: lead.title,
      clientAddress: [lead.address, lead.city].filter(Boolean).join(', '),
      attentionTo: f.attention ? { name: f.attention } : undefined,
      preparedByName: userProfile!.full_name,
      scopeOfWork: f.cover,
      coverLetter: f.cover,
      scopeSections: templates.scopeSections,
      terms: templates.terms,
      deviceOwnership: templates.deviceOwnership,
      exclusions: DEFAULT_EXCLUSIONS,
      servicePlanPreset: preset,
      servicePlan: rows.filter((r) => r.service.trim()),
      serviceVisitsPerMonth: SERVICE_PLAN_PRESETS[preset].serviceVisitsPerMonth,
      followUpVisitsPerMonth: SERVICE_PLAN_PRESETS[preset].followUpVisitsPerMonth,
      monthlyRate: Number(f.rate) || 0,
      taxMode: f.taxMode as 'exclusive',
      taxPercent: Number(f.tax) || 0,
      taxAmount: pricing.taxAmount,
      tenureMonths: Number(f.months) || 1,
      tenureStart: f.start,
      tenureEnd: tenureEnd(f.start, Number(f.months) || 1),
      discountPercent: Number(f.discount) || 0,
      discountAmount: pricing.discountAmount,
      subtotal: pricing.subtotal,
      validityDays: 30,
      paymentTerms: '',
      paymentTermsDays: 15,
      lineItems: [],
      templateSnapshot: { taxWording: templates.taxWording, paymentTerms: templates.paymentTerms },
    };
    await saveProposal({ id: proposal?.id, lead_id: lead.id, total_amount: pricing.totalAmount, details: details as Record<string, unknown> });
  };

  return (
    <FormModal title={proposal ? `Edit ${proposal.code}` : 'New proposal'} onClose={onClose} onSave={save}>
      <Input label="Attention to" value={f.attention} onChange={set('attention')} />
      <Select
        label="Service plan"
        value={preset}
        onChange={(v) => {
          setPreset(v as ServicePlanPreset);
          setRows(planFromPreset(v as ServicePlanPreset));
        }}
        options={Object.entries(SERVICE_PLAN_PRESETS).map(([k, v]) => [k, v.label])}
      />
      {rows.map((row, i) => {
        const change = (patch: Partial<typeof row>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)));
        return (
          <div key={row.id} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
            <input className="form-input" aria-label="Service" placeholder="Service" value={row.service} onChange={(e) => change({ service: e.target.value })} />
            <input className="form-input" aria-label="Formula / brand" placeholder="Formula / brand" value={row.formula || ''} onChange={(e) => change({ formula: e.target.value })} />
            <input className="form-input" aria-label="Frequency" placeholder="Frequency" value={row.frequency} onChange={(e) => change({ frequency: e.target.value })} />
            <button type="button" className="icon-btn" aria-label="Remove service" onClick={() => setRows(rows.filter((_, n) => n !== i))}><Trash2 size={16} /></button>
          </div>
        );
      })}
      <button type="button" className="btn btn-sm btn-secondary" style={{ marginBottom: 12 }} onClick={() => setRows([...rows, { id: crypto.randomUUID(), service: '', frequency: '' }])}>Add service</button>
      <div className="grid-2">
        <Input label="Monthly charges (PKR)" type="number" min={0} value={f.rate} onChange={set('rate')} required />
        <Select label="Tax" value={f.taxMode} onChange={set('taxMode')} options={[['exclusive', 'Added on top'], ['inclusive', 'Included in charges']]} />
        <Input label="Sales tax %" type="number" min={0} value={f.tax} onChange={set('tax')} />
        <Input label="Tenure (months)" type="number" min={1} value={f.months} onChange={set('months')} />
        <Input label="Starts" type="date" value={f.start} onChange={set('start')} />
        <Input label="Discount %" type="number" min={0} max={100} value={f.discount} onChange={set('discount')} />
      </div>
      <Area label="Cover letter" rows={5} value={f.cover} onChange={set('cover')} />
      <div className="info-hint">Total for the tenure: <strong>{money(pricing.totalAmount)}</strong></div>
    </FormModal>
  );
};

/** The quotation part of a lead's drawer. */
export const LeadProposals: React.FC<{ lead: Lead }> = ({ lead }) => {
  const proposals = useTable('proposals');
  const [editing, setEditing] = useState<Proposal | 'new' | null>(null);
  const { busy, run } = useRun();
  const items = proposals.rows.filter((p) => p.lead_id === lead.id).sort((a, b) => b.created_at.localeCompare(a.created_at));

  const pdf = (p: Proposal) => run(async () => (await import('../../lib/proposalPdf')).proposalPdf.download(toDoc(p)), 'PDF downloaded');
  const whatsapp = (p: Proposal) =>
    `https://wa.me/${normalizePakistaniPhone(lead.phone).replace(/\D/g, '')}?text=${encodeURIComponent(`Dear ${lead.contact_name || lead.title}, please find our proposal ${p.code} for ${lead.title} attached. Insect Killer Pest Management`)}`;
  const mark = (p: Proposal, status: Proposal['status']) =>
    run(() => saveProposal({ id: p.id, status, ...(status === 'sent' ? { sent_at: new Date().toISOString() } : {}) }));

  return (
    <div style={{ marginBottom: '1rem' }}>
      {items.map((p) => (
        <div key={p.id} className="proposal">
          <div>
            {p.code} · {money(p.total_amount)} · {showDay(p.created_at)} <Badge tone={p.status === 'accepted' ? 'completed' : p.status === 'declined' ? 'danger' : 'aligned'}>{STATUS[p.status]}</Badge>
          </div>
          <div className="chip-row">
            <button className="btn btn-sm btn-secondary" onClick={() => setEditing(p)}>Edit</button>
            <button className="btn btn-sm btn-secondary" disabled={busy} onClick={() => pdf(p)}>PDF</button>
            <a className="btn btn-sm btn-secondary" href={whatsapp(p)} target="_blank" rel="noreferrer">WhatsApp</a>
            {p.status === 'draft' && <button className="btn btn-sm btn-secondary" disabled={busy} onClick={() => mark(p, 'sent')}>Mark sent</button>}
            {p.status === 'sent' && (
              <>
                <button className="btn btn-sm btn-secondary" disabled={busy} onClick={() => mark(p, 'accepted')}>Accepted</button>
                <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => mark(p, 'declined')}>Declined</button>
              </>
            )}
          </div>
        </div>
      ))}
      <button className="btn btn-sm btn-secondary" onClick={() => setEditing('new')}>Prepare proposal</button>
      {editing && <ProposalForm proposal={editing === 'new' ? null : editing} lead={lead} onClose={() => setEditing(null)} />}
    </div>
  );
};
