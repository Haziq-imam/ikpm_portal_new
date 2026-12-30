// Reads a CSV export (Lusha, Apollo, a scrape) into leads for the shared pool.

/** Splits CSV text into rows. Handles quoted cells, doubled quotes and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.some((v) => v.trim()));
}

const HEADERS = {
  title: ['company', 'company name', 'business', 'name', 'title'],
  contact_name: ['person', 'contact', 'contact name', 'full name', 'contact person'],
  phone: ['phone', 'phone number', 'mobile', 'contact number'],
  email: ['email', 'email address', 'work email'],
  city: ['city'],
  area: ['area', 'locality', 'neighborhood'],
  address: ['address', 'full address', 'street'],
  source: ['source'],
};

export type ImportedLead = Record<keyof typeof HEADERS, string>;

/** Rows without a company or a phone number are counted as skipped. */
export function leadsFromCsv(text: string, source: string): { leads: ImportedLead[]; skipped: number } {
  const [head, ...rows] = parseCsv(text.replace(/^\uFEFF/, ''));
  if (!head) throw new Error('The file is empty.');
  const names = head.map((h) => h.trim().toLowerCase());
  const column = Object.fromEntries(Object.entries(HEADERS).map(([field, options]) => [field, options.map((o) => names.indexOf(o)).find((i) => i >= 0) ?? -1])) as Record<keyof typeof HEADERS, number>;
  if (column.title < 0 || column.phone < 0) throw new Error('The first row needs a "Company" column and a "Phone" column.');
  const leads = rows
    .map((r) => Object.fromEntries(Object.entries(column).map(([field, i]) => [field, (r[i] ?? '').trim()])) as ImportedLead)
    .filter((l) => l.title && l.phone)
    .map((l) => ({ ...l, source: l.source || source }));
  return { leads, skipped: rows.length - leads.length };
}
