import { existingReport } from '../lib/inspection';
import type { Inspection } from '../data/types';
import { describe, expect, it } from 'vitest';
import { PAGES, ROLE_PAGES } from '../lib/pages';
import { APP_ROLES } from '../lib/roles';
import { cameFrom, clientStatus, pcoCostRows, phoneKey, stepOf } from '../lib/flow';
import { showTime, visibleDays } from '../lib/dates';
import { moveFinding, openGaps, type Finding } from '../lib/inspection';

const labels = (role: keyof typeof ROLE_PAGES) => ROLE_PAGES[role].map((k) => PAGES[k]);

describe('roles and their pages', () => {
  it('has exactly the five roles', () => {
    expect(APP_ROLES.map((r) => r.label)).toEqual(['Admin', 'Sales', 'Operation', 'Entomologist', 'Client']);
  });

  it('gives Sales only its two pages', () => {
    expect(labels('sales')).toEqual(['My sales', 'Leads']);
  });

  it('gives each other role its own pages', () => {
    expect(labels('operation')).toEqual(['Calendar', 'Align Service', 'Monthly Status']);
    expect(labels('entomologist')).toEqual(['Calendar', 'Inspections']);
    expect(labels('admin')).toEqual(['Calendar', 'Manage']);
    expect(labels('client')).toEqual(['Calendar', 'Documents', 'Service Status']);
  });
});

describe('flow rules', () => {
  it('puts every stage in one of the four columns', () => {
    expect([stepOf('new'), stepOf('meeting'), stepOf('inspected'), stepOf('proposal_sent')]).toEqual(['follow_up', 'meeting', 'visit', 'quotation']);
  });

  it('says which column a lead came from', () => {
    const a = (outcome: string, day: number, note: string | null = null) => ({ lead_id: 'l', outcome, note, created_at: `2026-12-0${day}` }) as never;
    const lead = { id: 'l', stage: 'proposal_sent' as const };
    const history = [a('Added to My sales (Follow up)', 1), a('Moved to Meeting', 2, 'met the owner'), a('Moved to Quotation', 3), a('Quotation', 4)];
    expect(cameFrom(lead, history)).toMatchObject({ from: 'Meeting', note: 'met the owner' });
    expect(cameFrom(lead, [a('Added to My sales (Quotation)', 1)]).from).toBe('New');
    expect(cameFrom(lead, [a('Moved to my sales', 1)]).from).toBe('Leads');
  });

  it('treats both ways of writing a number as one', () => {
    expect(phoneKey('+92 313 2837475')).toBe(phoneKey('0313-2837475'));
  });

  it('tells a client only Aligned or Completed', () => {
    expect(clientStatus('aligned')).toBe('aligned');
        expect(clientStatus('completed')).toBe('completed');
  });

  it('totals a PCO month, leaving out reports sent back', () => {
    const report = (id: string, date: string, status: string) => ({ id, job_id: 'j', service_date: date, status }) as never;
    const cost = (id: string) => ({ report_id: id, pco_id: 'p', petrol_cost: 500, other_cost: 100, other_description: 'toll' }) as never;
    const { rows, total } = pcoCostRows(
      'p',
      '2026-12',
      [cost('a'), cost('b'), cost('c')],
      [report('a', '2026-12-02', 'submitted'), report('b', '2026-12-09', 'sent_back'), report('c', '2026-11-30', 'verified')],
      []
    );
    expect(rows).toHaveLength(1);
    expect(total).toBe(600);
  });
});

describe('findings', () => {
  const f = (fixedDate = '') => ({ fixedDate }) as Finding;

  it('counts the open gaps', () => {
    expect(openGaps([f(), f('2026-12-20')])).toBe(1);
  });

  it('renumbers by dragging a row to another place', () => {
    const items = ['a', 'b', 'c'].map((id) => ({ id }) as Finding);
    expect(moveFinding(items, 'b', 'a').map((f) => f.id)).toEqual(['b', 'a', 'c']);
    expect(moveFinding(items, 'c', 'a').map((f) => f.id)).toEqual(['c', 'a', 'b']);
  });

  it('shows times on a 12-hour clock', () => {
    expect([showTime('14:00:00'), showTime('00:30'), showTime(null)]).toEqual(['2:00 PM', '12:30 AM', '']);
  });
});

describe('calendar days', () => {
  it('fills whole weeks from Sunday', () => {
    const month = visibleDays('month', '2026-12-26');
    expect(month[0]).toBe('2026-11-29');
    expect(month.length % 7).toBe(0);
    expect(visibleDays('week', '2026-12-26')[0]).toBe('2026-12-20');
    expect(visibleDays('day', '2026-12-26')).toEqual(['2026-12-26']);
  });
});

describe('one inspection report per site', () => {
  const row = (id: string, site: string | null, items: number, extra = {}) =>
    ({ id, client_id: 'c1', lead_id: null, site, created_at: id, findings: { items: Array(items).fill({}) }, ...extra }) as unknown as Inspection;
  const all = [row('a', null, 0), row('b', '', 2), row('c', 'Factory', 1), row('d', null, 5, { client_id: null, lead_id: 'l1' })];

  it('finds the report of the same site, preferring the one with work in it', () => {
    expect(existingReport(all, ['c1'], 'Main office')?.id).toBe('b');
    expect(existingReport(all, ['c1'], 'Head Office')?.id).toBe('b');
    expect(existingReport(all, ['c1'], ' factory ')?.id).toBe('c');
    expect(existingReport(all, ['c1', 'l1'], '')?.id).toBe('d');
  });

  it('allows a new report for another site or another client', () => {
    expect(existingReport(all, ['c1'], 'Warehouse')).toBeUndefined();
    expect(existingReport(all, ['c2'], '')).toBeUndefined();
  });
});
