import React from 'react';
import { useTable } from '../data/liveTable';
import { JOB_LABELS, clientStatus, visitLabel } from '../lib/flow';
import { showDay } from '../lib/dates';
import { Badge, List, Page, Row } from '../ui';

export default function ServiceStatus() {
  const jobs = useTable('service_jobs');
  const services = useTable('client_services');
  const items = [...jobs.rows].sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date));
  return (
    <Page title="Service Status" line="Your aligned and completed services.">
      <List state={jobs} count={items.length} empty="No services yet.">
        {items.map((j) => (
          <Row key={j.id} title={visitLabel(j, services.rows.find((s) => s.id === j.client_service_id))} badge={<Badge tone={clientStatus(j.status)}>{JOB_LABELS[clientStatus(j.status)]}</Badge>} detail={showDay(j.scheduled_date)} />
        ))}
      </List>
    </Page>
  );
}
