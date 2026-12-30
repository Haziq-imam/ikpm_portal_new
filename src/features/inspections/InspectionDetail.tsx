// One inspection: a findings table that is typed into directly.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Eye, GripVertical, ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTable } from '../../data/liveTable';
import { updateInspection } from '../../data/api';
import type { Inspection } from '../../data/types';
import { ACCEPT_ATTR, uploadFile, validateFile } from '../../lib/cloudinary';
import { INSPECTION_LABELS, SEVERITIES, blankFinding, moveFinding, type Finding } from '../../lib/inspection';
import { showDay } from '../../lib/dates';
import { roleLabel } from '../../lib/roles';
import { Badge, useRun } from '../../ui';
import { ClientForm } from '../clients/forms';
import { NewInspection } from './NewInspection';
import { PdfPreview } from './PdfPreview';
import { PictureEditor } from './PictureEditor';
import { useFindings } from './useFindings';
import { useSubjects } from './subject';

const PICTURES = ACCEPT_ATTR.split(',').filter((t) => /jpe?g|png|webp/.test(t)).join(',');

/** A text box as tall as what is in it, so nothing has to be scrolled. */
const Text: React.FC<{ label: string; value: string; disabled: boolean; onChange: (v: string) => void }> = ({ label, value, disabled, onChange }) => {
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  });
  return <textarea ref={box} className="cell-input" rows={1} aria-label={label} placeholder={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
};

export const InspectionDetail: React.FC<{ inspection: Inspection; onBack: () => void }> = ({ inspection, onBack }) => {
  const { isAdmin, role } = useAuth();
  const people = useTable('profiles');
  const subjectOf = useSubjects();
  const { busy, run } = useRun();
  const { items, change, flush, state, unsaved } = useFindings(inspection);
  const [dragged, setDragged] = useState<string | null>(null);
  const [picture, setPicture] = useState<{ findingId: string; source: Blob; replaces?: string; queue: File[] } | null>(null);
  const { company, site, lead, code, contact } = subjectOf(inspection);
  const standalone = !inspection.lead_id && !inspection.client_id;
  const [details, setDetails] = useState(false);
  const done = inspection.status === 'done';
  const [converting, setConverting] = useState(false);
  // Rows are read until their edit button is pressed; a new row starts open
  const [editing, setEditing] = useState<string[]>([]);
  const [preview, setPreview] = useState<{ blob: Blob; fileName: string } | null>(null);
  const toggle = (id: string) => {
    if (editing.includes(id)) void flush();
    setEditing((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));
  };
  const rows = items;

  const patch = (id: string, values: Partial<Finding>) => change((old) => old.map((f) => (f.id === id ? { ...f, ...values } : f)));
  const add = () => {
    const finding = blankFinding(items.at(-1)?.department ?? site);
    change((old) => [...old, finding]);
    setEditing((old) => [...old, finding.id]);
  };
  const remove = (f: Finding) => {
    const empty = !f.observation && !f.risk && !f.recommendation && !f.photos.length;
    if (empty || window.confirm(`Delete finding ${rows.indexOf(f) + 1}?`)) change((old) => old.filter((x) => x.id !== f.id));
  };
  const drop = (targetId: string) => {
    if (dragged) change((old) => moveFinding(old, dragged, targetId));
    setDragged(null);
  };
  // ---------- Pictures ----------
  const choose = (findingId: string, files: File[]) => {
    const [first, ...queue] = files.filter((file) => file.type.startsWith('image/') && !validateFile(file));
    if (first) setPicture({ findingId, source: first, queue });
    else if (files.length) window.alert('Choose JPG, PNG or WEBP pictures under 10 MB.');
  };
  const edit = (findingId: string, url: string) =>
    run(async () => setPicture({ findingId, source: await (await fetch(url)).blob(), replaces: url, queue: [] }), 'Picture opened');
  const savePicture = async (blob: Blob) => {
    const scope = inspection.client_id
      ? { ownerScope: 'client' as const, clientId: inspection.client_id, category: 'inspections' }
      : { ownerScope: 'company' as const, category: 'inspections' };
    const { url } = await uploadFile(blob, { scope, subPath: inspection.id, fileName: 'finding.jpg' });
    const { findingId, replaces } = picture!;
    change((old) => old.map((f) => (f.id !== findingId ? f : { ...f, photos: replaces ? f.photos.map((p) => (p === replaces ? url : p)) : [...f.photos, url] })));
  };
  const nextPicture = () => setPicture((old) => (old?.queue.length ? { findingId: old.findingId, source: old.queue[0], queue: old.queue.slice(1) } : null));

  const setStatus = (values: Parameters<typeof updateInspection>[1], message: string) =>
    run(async () => {
      await flush();
      if (unsaved()) throw new Error('Save the findings first.');
      await updateInspection(inspection.id, values);
    }, message);
  const inspector = people.rows.find((p) => p.id === inspection.inspector_id);
  const pdf = () =>
    run(async () => {
      const { buildInspectionPdf } = await import('../../lib/inspectionPdf');
      const preparedBy = inspector && `${inspector.full_name} (${roleLabel(inspector.role)})`;
      setPreview(await buildInspectionPdf({ company, site, documentNo: code, address: inspection.address ?? '', date: inspection.scheduled_date, preparedBy, findings: rows }));
    }, 'Preview ready');

  return (
    <>
      <button className="link-btn" onClick={onBack}><ArrowLeft size={14} /> All inspections</button>
      <header className="page-head">
        <div>
          <h1>{site}</h1>
          <p>{[company, `Visit by ${showDay(inspection.scheduled_date)}`, inspector?.full_name].filter(Boolean).join(' · ')}</p>
          {(inspection.address || contact) && <p>{[inspection.address, contact].filter(Boolean).join(' · ')}</p>}
        </div>
        <div className="chip-row" style={{ alignItems: 'center' }}>
          {!done && <span className={`cell-sub ${state === 'failed' ? 'tone-danger' : ''}`} role="status">{state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving…' : 'Not saved'}</span>}
          {state === 'failed' && <button className="btn btn-sm btn-secondary" onClick={() => void flush()}>Try again</button>}
          <button className="btn btn-secondary" disabled={busy} onClick={pdf}><Eye size={15} /> Preview PDF</button>
          <Badge tone={inspection.status}>{INSPECTION_LABELS[inspection.status]}</Badge>
          {done ? (
            <button className="btn btn-sm btn-secondary" disabled={busy} onClick={() => setStatus({ status: 'in_progress', completed_at: null }, 'Reopened')}>Reopen</button>
          ) : (
            <button className="btn btn-sm btn-secondary" disabled={busy} onClick={() => setStatus({ status: 'done', completed_at: new Date().toISOString() }, 'Inspection completed')}>Complete</button>
          )}
          {standalone && !done && <button className="btn btn-sm btn-secondary" onClick={() => setDetails(true)}>Edit details</button>}
          {lead && lead.stage !== 'converted' && isAdmin && role === 'admin' && (
            <button className="btn btn-sm btn-secondary" disabled={busy} onClick={() => setConverting(true)}>Add as Client</button>
          )}
        </div>
      </header>

      <table className="findings">
        <thead>
          <tr>
            <th className="c-no">S.No</th>
            <th className="c-dept">Department</th>
            <th className="c-loc">Location</th>
            <th>Observation</th>
            <th className="c-pic">Pictorial view</th>
            <th>Risk</th>
            <th>Recommendation</th>
            <th className="c-date">Gap found<br />Fix date</th>
            <th className="c-class">Classification<br />Responsibility</th>
            {!done && <th className="c-del" aria-label="Delete and edit" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((f, i) => {
                  const serial = rows.indexOf(f) + 1;
                  const locked = done || !editing.includes(f.id);
                  return (
                  <tr key={f.id} className={dragged === f.id ? 'dragging' : ''} onDragOver={(e) => dragged && e.preventDefault()} onDrop={() => drop(f.id)}>
                    <td className="c-no">
                      <div className="serial">
                        {!done && (
                          <span className="grip" draggable title="Drag to change the order" onDragStart={(e) => { setDragged(f.id); e.dataTransfer.setData('text/plain', f.id); e.dataTransfer.setDragImage(e.currentTarget.closest('tr')!, 20, 20); }} onDragEnd={() => setDragged(null)}>
                            <GripVertical size={14} />
                          </span>
                        )}
                        <strong>{serial}</strong>
                      </div>
                      {!done && (
                        <div className="nudge">
                          <button aria-label={`Move finding ${serial} up`} disabled={i === 0} onClick={() => change((old) => moveFinding(old, f.id, rows[i - 1].id))}><ArrowUp size={13} /></button>
                          <button aria-label={`Move finding ${serial} down`} disabled={i === rows.length - 1} onClick={() => change((old) => moveFinding(old, f.id, rows[i + 1].id))}><ArrowDown size={13} /></button>
                        </div>
                      )}
                    </td>
                    <td data-label="Department"><Text label="Department" value={f.department} disabled={locked} onChange={(department) => patch(f.id, { department })} /></td>
                    <td data-label="Location"><Text label="Location" value={f.location} disabled={locked} onChange={(location) => patch(f.id, { location })} /></td>
                    <td data-label="Observation"><Text label="Observation" value={f.observation} disabled={locked} onChange={(observation) => patch(f.id, { observation })} /></td>
                    <td data-label="Pictorial view">
                      <div className="shots">
                        {f.photos.map((url) =>
                          locked ? (
                            <a key={url} href={url} target="_blank" rel="noreferrer"><img className="shot" src={url} alt={f.observation} /></a>
                          ) : (
                            <button key={url} className="shot-btn" title="Crop, adjust or remove" onClick={() => edit(f.id, url)}><img className="shot" src={url} alt={f.observation} /></button>
                          )
                        )}
                        {!locked && (
                          <label className="shot-add" title="Add picture">
                            <ImagePlus size={16} />
                            <input type="file" multiple hidden accept={PICTURES} aria-label={`Add picture to finding ${serial}`} onChange={(e) => { choose(f.id, Array.from(e.target.files || [])); e.target.value = ''; }} />
                          </label>
                        )}
                      </div>
                    </td>
                    <td data-label="Risk"><Text label="Risk" value={f.risk} disabled={locked} onChange={(risk) => patch(f.id, { risk })} /></td>
                    <td data-label="Recommendation"><Text label="Recommendation" value={f.recommendation} disabled={locked} onChange={(recommendation) => patch(f.id, { recommendation })} /></td>
                    <td data-label="Gap found and fix date">
                      <input type="date" className="cell-input found" aria-label="Gap found date" value={f.foundDate} disabled={locked} onChange={(e) => patch(f.id, { foundDate: e.target.value })} />
                      <input type="date" className="cell-input" aria-label="Fix date" value={f.fixedDate} disabled={locked} onChange={(e) => patch(f.id, { fixedDate: e.target.value })} />
                      {!f.fixedDate && <span className="badge tone-danger">Open</span>}
                    </td>
                    <td data-label="Classification and responsibility">
                      <select className={`cell-input sev-${f.severity.toLowerCase()}`} aria-label="Gap classification" value={f.severity} disabled={locked} onChange={(e) => patch(f.id, { severity: e.target.value as Finding['severity'] })}>
                        {SEVERITIES.map((s) => <option key={s}>{s}</option>)}
                      </select>
                      <select className="cell-input" aria-label="Responsibility" value={f.responsibility} disabled={locked} onChange={(e) => patch(f.id, { responsibility: e.target.value as Finding['responsibility'] })}>
                        <option>Client</option>
                        <option>IKPM</option>
                      </select>
                    </td>
                    {!done && (
                      <td className="c-del">
                        <button className="icon-btn" aria-label={`Delete finding ${serial}`} title="Delete" onClick={() => remove(f)}><Trash2 size={15} /></button>
                        <button className={`icon-btn ${locked ? '' : 'on'}`} aria-label={locked ? `Edit finding ${serial}` : `Finish editing finding ${serial}`} title={locked ? 'Edit' : 'Done'} onClick={() => toggle(f.id)}>
                          {locked ? <Pencil size={15} /> : <Check size={15} />}
                        </button>
                      </td>
                    )}
                  </tr>
                  );
          })}
        </tbody>
        {!done && (
          <tfoot>
            <tr>
              <td colSpan={10}>
                <button type="button" className="add-row" onClick={add}><Plus size={15} /> Add finding</button>
              </td>
            </tr>
          </tfoot>
        )}
      </table>
      {!items.length && done && <div className="empty">No findings.</div>}

      {converting && lead && <ClientForm client={null} lead={lead} onClose={() => setConverting(false)} />}
      {details && <NewInspection edit={inspection} onClose={() => setDetails(false)} />}
      {preview && <PdfPreview blob={preview.blob} fileName={preview.fileName} onClose={() => setPreview(null)} />}
      {picture && (
        <PictureEditor
          key={`${picture.findingId}-${picture.queue.length}-${picture.source.size}`}
          source={picture.source}
          onApply={savePicture}
          onClose={nextPicture}
          onRemove={picture.replaces ? () => { patch(picture.findingId, { photos: items.find((f) => f.id === picture.findingId)!.photos.filter((p) => p !== picture.replaces) }); setPicture(null); } : undefined}
        />
      )}
    </>
  );
};
