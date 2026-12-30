import { describe, expect, it } from 'vitest';
import { leadsFromCsv, parseCsv } from '../lib/csv';

describe('lead import', () => {
  it('reads quoted cells with commas, quotes and line breaks', () => {
    expect(parseCsv('a,b\r\n"1, ""two""","x\ny"\n')).toEqual([['a', 'b'], ['1, "two"', 'x\ny']]);
  });

  it('maps the columns and skips rows without a company or phone', () => {
    const { leads, skipped } = leadsFromCsv('\uFEFFCompany,Phone,City\nKoyla Chai,+92 320 2828280,Karachi\nNo Phone,,Karachi\n', 'Scrape');
    expect(skipped).toBe(1);
    expect(leads).toEqual([{ title: 'Koyla Chai', contact_name: '', phone: '+92 320 2828280', email: '', city: 'Karachi', area: '', address: '', source: 'Scrape' }]);
  });

  it('needs a company and a phone column', () => {
    expect(() => leadsFromCsv('Name of shop,Number\nx,1', 'x')).toThrow(/Company/);
  });
});
