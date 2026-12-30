import React, { useState } from 'react';
import { useTable } from '../data/liveTable';
import { pcoCostRows, visitLabel } from '../lib/flow';
import { money, showDay, today } from '../lib/dates';
import { Empty, Input, Page, Select } from '../ui';

export default function PcoCosts() {
  const employees = useTable('employees');
  const costs = useTable('service_report_costs');
  const reports = useTable('service_reports');
  const jobs = useTable('service_jobs');
  const services = useTable('client_services');
  const clients = useTable('clients');
  const [pco, setPco] = useState('');
  const [month, setMonth] = useState(today().slice(0, 7));
  const { rows, total } = pcoCostRows(pco, month, costs.rows, reports.rows, jobs.rows);

  return (
    <Page title="PCO Costs" line="Petrol and other costs from submitted reports.">
      <div className="toolbar">
        <Select label="PCO" value={pco} onChange={setPco} options={employees.rows.map((e) => [e.id, e.name])} placeholder="Select a PCO" />
        <Input label="Month" type="month" value={month} onChange={setMonth} />
      </div>
      {!pco ? <Empty>Select a PCO.</Empty> : !rows.length ? <Empty>No costs this month.</Empty> : (
        <div className="card table-wrap">
          <table className="data-table">
            <thead><tr><th>Date</th><th>Client</th><th>Treatments</th><th>Petrol</th><th>Other</th><th>Total</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const service = services.rows.find((s) => s.id === r.job?.client_service_id);
                return (
                  <tr key={r.report.id}>
                    <td>{showDay(r.report.service_date)}</td>
                    <td>{clients.rows.find((c) => c.id === service?.client_id)?.name}</td>
                    <td>{visitLabel(r.job, service)}</td>
                    <td>{money(r.petrol)}</td>
                    <td>{money(r.other)} {r.description}</td>
                    <td>{money(r.total)}</td>
                  </tr>
                );
              })}
              <tr><td colSpan={5}><strong>Monthly total</strong></td><td><strong>{money(total)}</strong></td></tr>
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}
