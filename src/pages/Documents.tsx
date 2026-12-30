// Client only. The database returns just the files of this client's visit reports.
import React from 'react';
import { useTable } from '../data/liveTable';
import { Thumbs, savedFile } from '../features/calendar/ReportFiles';
import { showDay } from '../lib/dates';
import { List, Page, Row } from '../ui';

export default function Documents() {
  const documents = useTable('documents');
  const items = [...documents.rows].sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));
  return (
    <Page title="Documents" line="Reports of your completed services.">
      <List state={documents} count={items.length} empty="No documents yet.">
        {items.map((d) => (
          <Row key={d.id} title={d.title} detail={showDay(d.uploaded_at)}>
            <Thumbs files={[savedFile(d)]} />
            <a className="btn btn-sm btn-primary" href={d.url} target="_blank" rel="noreferrer">Open</a>
          </Row>
        ))}
      </List>
    </Page>
  );
}
