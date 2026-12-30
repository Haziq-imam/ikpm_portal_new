// The few building blocks every page uses.
import React, { useState } from 'react';
import { Modal } from '../components/common/Modal';
import { useNotification } from '../contexts/NotificationContext';

export const Page: React.FC<{ title: string; line: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, line, action, children }) => (
  <>
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        <p>{line}</p>
      </div>
      {action}
    </header>
    {children}
  </>
);

export const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="form-group">
    <span className="form-label">{label}</span>
    {children}
  </label>
);

export const Input: React.FC<{ label: string; value: string | number; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>> = ({ label, value, onChange, ...rest }) => (
  <Field label={label}>
    <input className="form-input" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
  </Field>
);

export const Area: React.FC<{ label: string; value: string; onChange: (v: string) => void; rows?: number; required?: boolean }> = ({ label, value, onChange, rows = 3, required }) => (
  <Field label={label}>
    <textarea className="form-textarea" rows={rows} value={value} required={required} onChange={(e) => onChange(e.target.value)} />
  </Field>
);

export const Select: React.FC<{ label: string; value: string; onChange: (v: string) => void; options: [string, string][]; placeholder?: string; required?: boolean; disabled?: boolean }> = ({ label, value, onChange, options, placeholder, required, disabled }) => (
  <Field label={label}>
    <select className="form-select" value={value} required={required} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  </Field>
);

export const Badge: React.FC<{ tone?: string; children: React.ReactNode }> = ({ tone = 'muted', children }) => (
  <span className={`badge tone-${tone}`}>{children}</span>
);

export const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="empty">{children}</div>;

/** A card per record: heading, grey detail lines, then its actions. */
export const Row: React.FC<{ title: React.ReactNode; detail?: React.ReactNode; badge?: React.ReactNode; children?: React.ReactNode }> = ({ title, detail, badge, children }) => (
  <article className="card row">
    <div className="row-main">
      <div className="row-title">{title} {badge}</div>
      {detail && <div className="row-detail">{detail}</div>}
    </div>
    {children && <div className="row-actions">{children}</div>}
  </article>
);

/** Shows loading, failure or "nothing yet" for a list. */
export const List: React.FC<{ state: { loading: boolean; error: string | null }; count: number; empty: string; children: React.ReactNode }> = ({ state, count, empty, children }) => (
  <>
    {state.error && <div className="error-hint">{state.error}</div>}
    {count ? <div className="list">{children}</div> : <Empty>{state.loading ? 'Loading…' : empty}</Empty>}
  </>
);

/** Runs a save, reports the outcome, and keeps the button disabled meanwhile. */
export function useRun() {
  const { success, error } = useNotification();
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>, done = 'Saved') => {
    setBusy(true);
    try {
      await action();
      success(done, '');
      return true;
    } catch (e) {
      error('Could not do that', e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export const FormModal: React.FC<{ title: string; onClose: () => void; onSave: () => Promise<unknown>; saveLabel?: string; children: React.ReactNode }> = ({ title, onClose, onSave, saveLabel = 'Save', children }) => {
  const { busy, run } = useRun();
  return (
    <Modal isOpen onClose={() => !busy && onClose()} title={title}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(onSave)) onClose();
        }}
      >
        {children}
        <button type="submit" className="btn btn-primary wide" disabled={busy}>{busy ? 'Saving…' : saveLabel}</button>
      </form>
    </Modal>
  );
};
