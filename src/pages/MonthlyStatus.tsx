import React, { useState } from 'react';
import { useTable } from '../data/liveTable';
import { JOB_LABELS, visitLabel } from '../lib/flow';
import { showDay, today } from '../lib/dates';
import { Badge, Empty, Input, Page, Row, Select } from '../ui';

export default function MonthlyStatus() {
  const clients = useTable('clients');
  const sites = useTable('sites');
  const services = useTable('client_services');
  const jobs = useTable('service_jobs');
  const [clientId, setClientId] = useState('');
  const [month, setMonth] = useState(today().slice(0, 7));
  const mine = sites.rows.filter((s) => s.client_id === clientId);
  const serviceOf = (id: string) => services.rows.find((s) => s.id === id);

  return (
    <Page title="Monthly Status" line="Where each branch stands in a month.">
      <div className="toolbar">
        <Select label="Client" value={clientId} onChange={setClientId} options={clients.rows.map((c) => [c.id, c.name])} placeholder="Select a client" />
        <Input label="Month" type="month" value={month} onChange={setMonth} />
      </div>
      {!clientId ? <Empty>Select a client.</Empty> : !mine.length ? <Empty>This client has no sites.</Empty> : (
        <div className="list">
          {mine.map((s) => {
            const inMonth = jobs.rows
              .filter((j) => serviceOf(j.client_service_id)?.site_id === s.id && j.scheduled_date.startsWith(month))
              .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));
            return (
              <Row
                key={s.id}
                title={s.name}
                badge={!inMonth.length && <Badge>Not aligned</Badge>}
                detail={inMonth.length ? <>{inMonth.map((j) => <div key={j.id}>{showDay(j.scheduled_date)} <Badge tone={j.status}>{JOB_LABELS[j.status]}</Badge> {visitLabel(j, serviceOf(j.client_service_id))}</div>)}</> : undefined}
              />
            );
          })}
        </div>
      )}
    </Page>
  );
}
