// Dates are handled as local "YYYY-MM-DD" strings, the same form the database uses.
const pad = (n: number) => String(n).padStart(2, '0');

export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDay(new Date());
export const fromIso = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (day: string, n: number) => {
  const d = fromIso(day);
  d.setDate(d.getDate() + n);
  return isoDay(d);
};
export const addMonths = (day: string, n: number) => {
  const d = fromIso(day);
  return isoDay(new Date(d.getFullYear(), d.getMonth() + n, 1));
};

export type CalendarView = 'month' | 'week' | 'day';

/** The days a calendar view shows. Weeks start on Sunday. */
export function visibleDays(view: CalendarView, anchor: string): string[] {
  if (view === 'day') return [anchor];
  const first = view === 'month' ? `${anchor.slice(0, 7)}-01` : anchor;
  const start = addDays(first, -fromIso(first).getDay());
  if (view === 'week') return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const d = fromIso(first);
  const last = isoDay(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  const days: string[] = [];
  for (let day = start; day <= last || days.length % 7; day = addDays(day, 1)) days.push(day);
  return days;
}

export const showDay = (day: string | null | undefined) =>
  day ? fromIso(day.slice(0, 10)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const showMoment = (at: string | null | undefined) =>
  at ? new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
/** "14:00:00" as "2:00 PM". */
export const showTime = (time: string | null | undefined) => {
  if (!time) return '';
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
export const money = (n: number | null | undefined) => `PKR ${Math.round(Number(n || 0)).toLocaleString('en-PK')}`;
