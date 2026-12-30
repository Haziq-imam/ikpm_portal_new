import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { inspectionsPath } from '../lib/pages';
import { useAuth } from '../contexts/AuthContext';
import { useTable } from '../data/liveTable';
import { JOB_LABELS, clientStatus, visitLabel } from '../lib/flow';
import { INSPECTION_LABELS, isMeeting } from '../lib/inspection';
import { addDays, addMonths, fromIso, showDay, showTime, today, visibleDays, type CalendarView } from '../lib/dates';
import { VisitDrawer } from '../features/calendar/VisitDrawer';
import { MeetingForm } from '../features/calendar/MeetingForm';
import { useSubjects } from '../features/inspections/subject';
import { NewInspection } from '../features/inspections/NewInspection';
import { Empty } from '../ui';

const LINES = {
  admin: 'Service visits, site inspections and meetings.',
  entomologist: 'Your inspection visits and meetings.',
  operation: 'Visits you have aligned and their reports.',
  client: 'Your aligned and completed services.',
  sales: '',
};

export default function Calendar() {
  const { role, userProfile } = useAuth();
  const jobs = useTable('service_jobs');
  const services = useTable('client_services');
  const clients = useTable('clients');
  const sites = useTable('sites');
  const inspections = useTable('inspections');
  const leads = useTable('leads');
  const subjectOf = useSubjects();
  const navigate = useNavigate();
  const [view, setView] = useState<CalendarView>('month');
  const [anchor, setAnchor] = useState(today());
  const [selected, setSelected] = useState(today());
  const [hidden, setHidden] = useState<string[]>([]);
  const [openJob, setOpenJob] = useState<string | null>(null);
  const [adding, setAdding] = useState<'visit' | 'meeting' | null>(null);
  const [openMeeting, setOpenMeeting] = useState<string | null>(null);
  const planner = role === 'admin' || role === 'entomologist';

  const labels: Record<string, string> = {
    ...JOB_LABELS,
    ...INSPECTION_LABELS,
    meeting: 'Meeting',
    meeting_done: 'Meeting done',
  };
  const events = [
    // The entomologist's calendar is their own work, not Operation's service visits
    ...(role === 'entomologist' ? [] : jobs.rows).map((j) => {
      const service = services.rows.find((s) => s.id === j.client_service_id);
      const client = clients.rows.find((c) => c.id === service?.client_id);
      const company = client?.name ?? '';
      const place = sites.rows.find((s) => s.id === service?.site_id);
      return {
        id: j.id,
        date: j.scheduled_date,
        time: j.scheduled_time,
        status: role === 'client' ? clientStatus(j.status) : j.status,
        company,
        site: place?.name ?? company,
        contact: (place ? [place.contact_name, place.contact_phone] : [client?.contact_name, client?.phone]).filter(Boolean).join(' · '),
        sub: visitLabel(j, service),
        job: j,
      };
    }),
    ...(planner ? inspections.rows : []).map((i) => {
      const meeting = isMeeting(i);
      const subject = subjectOf(i);
      return {
        ...subject,
        site: meeting ? i.address ?? '' : subject.site,
        id: i.id,
        date: i.scheduled_date,
        time: i.scheduled_time,
        status: meeting ? (i.status === 'done' ? 'meeting_done' : 'meeting') : (i.status as string),
        sub: meeting ? (i.status === 'done' ? 'Meeting done' : 'Meeting') : 'Site inspection',
        job: undefined,
      };
    }),
    // Meetings Sales has set on a lead are shown too, to read only
    ...(planner ? leads.rows.filter((l) => l.stage === 'meeting' && l.next_at) : []).map((l) => {
      const at = new Date(l.next_at!);
      return {
        id: l.id,
        date: at.toLocaleDateString('en-CA'),
        time: at.toTimeString().slice(0, 5),
        status: 'meeting',
        company: l.title,
        site: [l.contact_name, l.phone].filter(Boolean).join(' · '),
        sub: 'Sales meeting',
        job: undefined,
      };
    }),
  ].sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
  const own = [...Object.keys(INSPECTION_LABELS), 'meeting', 'meeting_done'];
  const statuses = role === 'client' ? ['aligned', 'completed'] : role === 'operation' ? Object.keys(JOB_LABELS) : role === 'entomologist' ? own : [...Object.keys(JOB_LABELS), ...own];
  const open = (e: (typeof events)[number]) => {
    if (e.job) return setOpenJob(e.id);
    const row = inspections.rows.find((i) => i.id === e.id);
    if (!row) return;
    if (isMeeting(row)) setOpenMeeting(row.id);
    else navigate(`${inspectionsPath(role)}?open=${row.id}`);
  };
  const goTo = (date: string) => {
    setSelected(date);
    setAnchor(date);
  };
  const meetingRow = inspections.rows.find((i) => i.id === openMeeting);
  const days = visibleDays(view, anchor);
  const month = anchor.slice(0, 7);
  const inView = events.filter((e) => (view === 'month' ? e.date.startsWith(month) : days.includes(e.date)));
  const shown = events.filter((e) => !hidden.includes(e.status));
  const onDay = shown.filter((e) => e.date === selected);
  const opened = events.find((e) => e.job && e.id === openJob);

  const move = (step: number) => {
    const next = view === 'month' ? addMonths(anchor, step) : addDays(anchor, step * (view === 'week' ? 7 : 1));
    setAnchor(next);
    if (view === 'day') setSelected(next);
  };
  const heading = view === 'month' ? fromIso(`${month}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : view === 'week' ? `Week of ${showDay(days[0])}` : showDay(anchor);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Calendar</h1>
          <p>{userProfile?.full_name} — {role && LINES[role]}</p>
        </div>
        {planner && (
          <div className="row-actions">
            <button className="btn btn-primary" onClick={() => setAdding('visit')}><Plus size={16} /> Add visit</button>
            <button className="btn btn-secondary" onClick={() => setAdding('meeting')}><Plus size={16} /> Add meeting</button>
          </div>
        )}
      </header>
      <div className="calendar">
        <aside>
          <div className="section-label">Calendar</div>
          {statuses.map((s) => {
            const count = inView.filter((e) => e.status === s).length;
            return (
              <button key={s} className={`status-row ${hidden.includes(s) ? 'off' : ''}`} aria-pressed={!hidden.includes(s)} onClick={() => setHidden(hidden.includes(s) ? hidden.filter((h) => h !== s) : [...hidden, s])}>
                <i className={`dot tone-${s}`} />
                <span>{labels[s]}</span>
                {count > 0 && <span className={`badge tone-${s}`}>{count}</span>}
              </button>
            );
          })}
        </aside>

        <section>
          <div className="cal-bar">
            <h2>{heading}</h2>
            <div className="segments">
              {(['month', 'week', 'day'] as const).map((v) => (
                <button key={v} className={view === v ? 'active' : ''} onClick={() => { setView(v); setAnchor(selected); }}>{v[0].toUpperCase() + v.slice(1)}</button>
              ))}
            </div>
            <div className="segments">
              <button aria-label="Previous" onClick={() => move(-1)}><ChevronLeft size={15} /></button>
              <button onClick={() => { setAnchor(today()); setSelected(today()); }}>Today</button>
              <button aria-label="Next" onClick={() => move(1)}><ChevronRight size={15} /></button>
            </div>
          </div>
          <div className={`cal-grid ${view === 'day' ? 'one' : ''}`}>
            {view !== 'day' && ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="cal-head">{d}</div>)}
            {days.map((day) => (
              <button
                key={day}
                aria-label={showDay(day)}
                className={['cal-day', day === selected && 'selected', day === today() && 'today', view === 'month' && !day.startsWith(month) && 'outside'].filter(Boolean).join(' ')}
                onClick={() => setSelected(day)}
              >
                <span className="dots">{shown.filter((e) => e.date === day).slice(0, 18).map((e) => <i key={e.id} className={`dot tone-${e.status}`} />)}</span>
                <span className="num">{fromIso(day).getDate()}</span>
              </button>
            ))}
          </div>
        </section>

        <aside>
          <h2>{selected === today() ? 'Today' : fromIso(selected).toLocaleDateString('en-GB', { weekday: 'long' })}</h2>
          <p className="cell-sub" style={{ marginBottom: '0.75rem' }}>{showDay(selected)}</p>
          {!onDay.length && <Empty>Nothing on this day.</Empty>}
          {onDay.map((e) => (
            <div key={e.id} className="agenda">
              <span className="when">{showTime(e.time)}</span>
              <button
                className={`tone-${e.status}`}
                disabled={role === 'client' || e.sub === 'Sales meeting'}
                title={labels[e.status]}
                onClick={() => open(e)}
              >
                <span className="cell-sub">{e.company}</span>
                <strong>{e.site}</strong>
                <span className="cell-sub">{e.status.startsWith('meeting') ? e.sub : `${e.sub} · ${labels[e.status]}`}</span>
              </button>
            </div>
          ))}
        </aside>
      </div>
      {opened?.job && <VisitDrawer job={opened.job} company={opened.company} site={opened.site} contact={'contact' in opened ? opened.contact : undefined} service={opened.sub} status={labels[opened.status]} onClose={() => setOpenJob(null)} />}
      {adding === 'visit' && <NewInspection date={selected} onClose={() => setAdding(null)} onCreated={(id, date) => (date ? goTo(date) : navigate(`${inspectionsPath(role)}?open=${id}`))} />}
      {adding === 'meeting' && <MeetingForm date={selected} onClose={() => setAdding(null)} onSaved={goTo} />}
      {meetingRow && <MeetingForm key={meetingRow.id} edit={meetingRow} onClose={() => setOpenMeeting(null)} onSaved={goTo} />}
    </>
  );
}
