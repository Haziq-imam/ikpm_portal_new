// One lead in the shared list: record the call, then save it for everyone or move it to My sales.
import React, { useState } from 'react';
import { Modal } from '../../components/common/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { addActivity, addLead, claimLead, updateLead } from '../../data/api';
import type { Lead } from '../../data/types';
import { Area, useRun } from '../../ui';
import { ClientForm } from '../clients/forms';
import { History } from './History';
import { LeadFields, leadForm, leadValues } from './LeadFields';

export const PoolDrawer: React.FC<{ lead: Lead | null; onClose: () => void }> = ({ lead, onClose }) => {
  const { userProfile, role } = useAuth();
  const { busy, run } = useRun();
  const [fields, setFields] = useState(() => leadForm(lead));
  const [notes, setNotes] = useState(lead?.notes ?? '');
  const isAdmin = role === 'admin';
  const [converting, setConverting] = useState(false);

  const patch = () => ({ ...leadValues(fields), notes: notes.trim() || null });
  const record = async (id: string, title: string) => {
    if (notes.trim() !== (lead?.notes ?? '') || title !== 'Details updated') {
      await addActivity({ lead_id: id, kind: 'note', outcome: title, note: notes.trim() || null });
    }
  };
  const save = async () => {
    if (!lead) return void (await addLead(patch()));
    await updateLead(lead.id, patch());
    await record(lead.id, 'Details updated');
  };
  const move = async () => {
    await claimLead(lead!.id, userProfile!.id, { ...patch(), stage: 'follow_up' });
    await record(lead!.id, 'Moved to My sales');
  };
  const act = async (action: () => Promise<unknown>, done: string) => {
    if (await run(action, done)) onClose();
  };

  // Starts from what is typed here, saved or not
  if (converting && lead) return <ClientForm client={null} lead={{ ...lead, ...patch() } as Lead} onClose={onClose} />;

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={lead ? lead.title : 'Add lead'}
      maxWidth="440px"
      footer={
        <div className="drawer-actions">
          <button className="btn btn-primary wide" disabled={busy} onClick={() => act(save, 'Saved')}>{isAdmin ? 'Save' : 'Save for the team'}</button>
          {lead && !lead.owner_id && <button className="btn btn-secondary wide" disabled={busy} onClick={() => act(move, 'Moved to My sales')}>Move to my sales</button>}
          {lead && isAdmin && <button className="btn btn-secondary wide" disabled={busy} onClick={() => setConverting(true)}>Add as Client</button>}
        </div>
      }
    >
      <LeadFields value={fields} onChange={setFields} />
      <Area label="Call notes" rows={4} value={notes} onChange={setNotes} />
      {lead && <History lead={lead} />}
    </Modal>
  );
};
