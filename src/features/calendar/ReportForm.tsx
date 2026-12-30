// The visit report, sent and corrected from the visit itself.
import React, { useState } from 'react';
import { useTable } from '../../data/liveTable';
import { addDocument, removeDocument, submitReport } from '../../data/api';
import type { ServiceJob } from '../../data/types';
import { uploadFile, validateFile } from '../../lib/cloudinary';
import { Area, Input, Select, useRun } from '../../ui';
import { FileBox, REPORT_FILES, ofCategory, savedFile, type ReportCategory } from './ReportFiles';

export const ReportForm: React.FC<{ job: ServiceJob; onSaved?: () => void }> = ({ job, onSaved }) => {
  const services = useTable('client_services');
  const employees = useTable('employees');
  const reports = useTable('service_reports');
  const costs = useTable('service_report_costs');
  const report = reports.rows.find((r) => r.job_id === job.id);
  const cost = costs.rows.find((c) => c.report_id === report?.id);
  // Only what has been typed; the rest comes from the visit or the report already there
  const [typed, setTyped] = useState<Partial<Record<'date' | 'pco' | 'petrol' | 'other' | 'description', string>>>({});
  const documents = useTable('documents');
  const saved = report ? documents.rows.filter((d) => d.service_report_id === report.id) : [];
  const none: Record<ReportCategory, File[]> = { chalan: [], work: [], other: [] };
  const [files, setFiles] = useState(none);
  const { busy, run } = useRun();
  const f = {
    date: report?.service_date ?? job.scheduled_date,
    pco: cost?.pco_id ?? '',
    petrol: String(cost?.petrol_cost || ''),
    other: String(cost?.other_cost || ''),
    description: cost?.other_description ?? '',
    ...typed,
  };
  const set = (key: keyof typeof typed) => (value: string) => setTyped((old) => ({ ...old, [key]: value }));

  const submit = async () => {
    const chosen = REPORT_FILES.flatMap((kind) => files[kind.category].map((file) => ({ file, kind })));
    for (const { file } of chosen) {
      const problem = validateFile(file);
      if (problem) throw new Error(problem);
    }
    const clientId = services.rows.find((s) => s.id === job.client_service_id)!.client_id;
    // Files first: if an upload fails, nothing has been submitted yet
    const uploaded = [];
    for (const { file, kind } of chosen) uploaded.push({ kind, stored: await uploadFile(file, { scope: { ownerScope: 'client', clientId, category: 'reports' } }) });
    const reportId = await submitReport({
      jobId: job.id,
      serviceDate: f.date,
      pcoId: f.pco,
      petrolCost: Number(f.petrol) || 0,
      otherCost: Number(f.other) || 0,
      otherDescription: f.description,
    });
    for (const { kind, stored } of uploaded) await addDocument({ serviceReportId: reportId }, kind.title, stored, kind.category);
  };

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(submit, 'Report submitted')) {
          setFiles(none);
          onSaved?.();
        }
      }}
    >
      <Input label="Service date" type="date" value={f.date} onChange={set('date')} required />
      {REPORT_FILES.map((kind) => (
        <FileBox
          key={kind.category}
          label={kind.label}
          accept={kind.accept}
          saved={ofCategory(saved, kind.category).map(savedFile)}
          chosen={files[kind.category]}
          onChoose={(list) => setFiles((old) => ({ ...old, [kind.category]: list }))}
          onRemoveSaved={(id) => window.confirm('Remove this file from the report?') && void run(() => removeDocument(id), 'Removed')}
        />
      ))}
      <Select label="PCO" value={f.pco} onChange={set('pco')} options={employees.rows.filter((p) => p.is_active).map((p) => [p.id, p.name])} placeholder="Select a PCO" required />
      <div className="grid-2">
        <Input label="Petrol cost (PKR)" type="number" min={0} value={f.petrol} onChange={set('petrol')} />
        <Input label="Other cost (PKR)" type="number" min={0} value={f.other} onChange={set('other')} />
      </div>
      <Area label="What was the other cost?" value={f.description} onChange={set('description')} required={Number(f.other) > 0} />
      <button type="submit" className="btn btn-primary wide" disabled={busy}>{busy ? 'Submitting…' : report ? 'Save report' : 'Submit report'}</button>
    </form>
  );
};
