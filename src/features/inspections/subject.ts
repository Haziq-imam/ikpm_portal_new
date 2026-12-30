import { useTable } from '../../data/liveTable';
import type { Inspection } from '../../data/types';

/** Who an inspection is for, and what to call its site. Most are typed on their own. */
export function useSubjects() {
  const leads = useTable('leads');
  const clients = useTable('clients');
  return (i: Inspection) => {
    const client = clients.rows.find((c) => c.id === i.client_id);
    const lead = leads.rows.find((l) => l.id === i.lead_id);
    const who = client ?? lead;
    return {
      company: i.client_name ?? client?.name ?? lead?.title ?? 'Unknown',
      site: i.site || who?.area || 'Head Office',
      // An inspection with no record behind it is numbered from its own id
      code: who?.code ?? `GA-${i.id.slice(0, 8).toUpperCase()}`,
      contact: (who ? [who.contact_name, who.phone] : [i.contact_name, i.contact_phone]).filter(Boolean).join(' · '),
      lead: client ? undefined : lead,
    };
  };
}
