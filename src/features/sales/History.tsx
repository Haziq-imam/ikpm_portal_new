import React from 'react';
import { History as HistoryIcon } from 'lucide-react';
import { useTable } from '../../data/liveTable';
import type { Lead } from '../../data/types';

/** Everything that happened to a lead, newest first. */
export const History: React.FC<{ lead: Lead }> = ({ lead }) => {
  const activities = useTable('lead_activities');
  const people = useTable('profiles');
  const nameOf = (id: string | null) => people.rows.find((p) => p.id === id)?.full_name ?? 'Import / System';
  const events = [
    ...activities.rows
      .filter((a) => a.lead_id === lead.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((a) => ({ id: a.id, at: a.created_at, who: nameOf(a.created_by), title: a.outcome || (a.kind === 'meeting' ? 'Meeting' : a.kind === 'follow_up' ? 'Follow up' : 'Note'), note: a.note })),
    { id: 'added', at: lead.created_at, who: nameOf(lead.created_by), title: lead.source ? `Added from ${lead.source}` : 'Lead added', note: null },
  ];

  return (
    <section className="history">
      <div className="history-head">
        <span><HistoryIcon size={14} /> History</span>
        <span>{events.length} {events.length === 1 ? 'event' : 'events'}</span>
      </div>
      {events.map((e) => {
        const at = new Date(e.at);
        return (
          <div key={e.id} className="event">
            <div className="event-day">
              {at.toLocaleDateString('en-GB', { weekday: 'short' })}
              <strong>{at.getDate()}</strong>
              {at.toLocaleDateString('en-GB', { month: 'short' })}
            </div>
            <div className="event-body">
              <strong>{e.title}</strong>
              <div className="cell-sub">{e.who} · {at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
              {e.note && <div className="event-note">{e.note}</div>}
            </div>
          </div>
        );
      })}
    </section>
  );
};
