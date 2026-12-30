// The pictures and papers of a visit report: three kinds, each shown as thumbnails that open full size.
import React, { useEffect, useMemo, useState } from 'react';
import { FileText, ImagePlus, X } from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import type { DocumentRow } from '../../data/types';
import { ACCEPT_ATTR } from '../../lib/cloudinary';

export const REPORT_FILES = [
  { category: 'chalan', label: 'Chalan picture', title: 'Chalan', accept: 'image/*,.pdf' },
  { category: 'work', label: 'During work pictures', title: 'Work picture', accept: 'image/*' },
  { category: 'other', label: 'Other pictures and documents', title: 'Other', accept: ACCEPT_ATTR },
] as const;

export type ReportCategory = (typeof REPORT_FILES)[number]['category'];

/** Anything saved before there were kinds counts as "other". */
export const ofCategory = (docs: DocumentRow[], category: ReportCategory) =>
  docs.filter((d) => (REPORT_FILES.some((k) => k.category === d.category) ? d.category : 'other') === category);

export interface Shown {
  key: string;
  url: string;
  name: string;
  image: boolean;
}

export const savedFile = (d: DocumentRow): Shown => ({ key: d.id, url: d.url, name: d.file_name, image: Boolean(d.file_type?.startsWith('image/')) || /\.(jpe?g|png|webp)$/i.test(d.file_name) });

export const Thumbs: React.FC<{ files: Shown[]; onRemove?: (key: string) => void }> = ({ files, onRemove }) => {
  const [open, setOpen] = useState<Shown | null>(null);
  return (
    <>
      {files.length > 0 && (
        <div className="thumbs">
          {files.map((f) => (
            <span key={f.key} className="thumb">
              {f.image ? (
                <button type="button" aria-label={`Preview ${f.name}`} onClick={() => setOpen(f)}><img src={f.url} alt={f.name} /></button>
              ) : (
                <a href={f.url} target="_blank" rel="noreferrer" title={f.name}><FileText size={22} /><em>{f.name}</em></a>
              )}
              {onRemove && <button type="button" className="thumb-x" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.key)}><X size={12} /></button>}
            </span>
          ))}
        </div>
      )}
      {open && (
        <Modal isOpen center onClose={() => setOpen(null)} title={open.name} maxWidth="900px">
          <img className="preview-full" src={open.url} alt={open.name} />
        </Modal>
      )}
    </>
  );
};

/** One kind of upload: what is already saved, what has been chosen now, and a button to add more. */
export const FileBox: React.FC<{ label: string; accept: string; saved: Shown[]; chosen: File[]; onChoose: (files: File[]) => void; onRemoveSaved: (id: string) => void }> = ({ label, accept, saved, chosen, onChoose, onRemoveSaved }) => {
  // Chosen files are previewed straight from the device, before anything is uploaded
  const local = useMemo(() => chosen.map((file, i) => ({ key: String(i), url: URL.createObjectURL(file), name: file.name, image: file.type.startsWith('image/') })), [chosen]);
  useEffect(() => () => local.forEach((f) => URL.revokeObjectURL(f.url)), [local]);
  return (
    <div className="form-group">
      <span className="form-label">{label}</span>
      <Thumbs files={saved} onRemove={onRemoveSaved} />
      <Thumbs files={local} onRemove={(key) => onChoose(chosen.filter((_, i) => String(i) !== key))} />
      <label className="btn btn-sm btn-secondary">
        <ImagePlus size={14} /> Add
        <input
          type="file"
          multiple
          hidden
          accept={accept}
          aria-label={label}
          onChange={(e) => {
            const added = Array.from(e.target.files ?? []);
            e.target.value = '';
            onChoose([...chosen, ...added]);
          }}
        />
      </label>
    </div>
  );
};
