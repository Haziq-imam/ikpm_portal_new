// The treatments of one visit: pick from the drop-down or type another. Chosen ones are listed one under another.
import React, { useState } from 'react';
import { X } from 'lucide-react';
import { sameName, treatmentNames } from '../../lib/flow';
import { Select } from '../../ui';

export const TreatmentPicker: React.FC<{ value: string[]; onChange: (v: string[]) => void; used?: string[] }> = ({ value, onChange, used = [] }) => {
  const [other, setOther] = useState('');
  const has = (name: string) => value.some((v) => sameName(v, name));
  // The usual treatments, then others typed on earlier visits
  const names = treatmentNames(used);
  const add = (name: string) => {
    if (name && !has(name)) onChange([...value, names.find((n) => sameName(n, name)) ?? name]);
  };
  const addOther = () => {
    add(other.trim());
    setOther('');
  };

  return (
    <div className="treatments">
      <Select label="Treatments" value="" onChange={add} options={names.filter((n) => !has(n)).map((n) => [n, n])} placeholder="Choose a treatment…" />
      {value.length > 0 && (
        <ul className="chosen">
          {value.map((name) => (
            <li key={name}>
              <span>{name}</span>
              <button type="button" aria-label={`Remove ${name}`} onClick={() => onChange(value.filter((v) => v !== name))}><X size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="other-treatment">
        <input className="form-input" aria-label="Other treatment" placeholder="Other treatment" value={other} onChange={(e) => setOther(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOther(); } }} />
        <button type="button" className="btn btn-secondary" disabled={!other.trim()} onClick={addOther}>Add</button>
      </div>
    </div>
  );
};
