// The inspection report: a white, landscape A4 PDF with the company header and footer on every page.
import jsPDF from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { companyProfile, DEFAULT_ACCENT_COLOR, type CompanyProfile } from '../services/companyProfile';
import { showDay } from './dates';
import type { Finding } from './inspection';

const PAGE_W = 297;
const PAGE_H = 210;
const M = 10;
const HEADER_H = 37; // the table starts below this on every page
const FOOTER_H = 16;
const PHOTO_H = 22;
const INK: [number, number, number] = [26, 26, 26];
const GREY: [number, number, number] = [110, 110, 110];
const LINE: [number, number, number] = [205, 205, 205];
const SEVERITY: Record<Finding['severity'], [number, number, number]> = {
  Low: [22, 130, 80],
  Moderate: [30, 90, 190],
  High: [185, 110, 0],
  Severe: [190, 30, 45],
};

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16);
  return Number.isNaN(n) ? [200, 16, 46] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

interface Picture {
  data: string;
  w: number;
  h: number;
}

/** A picture as data the PDF can hold, or nothing when it cannot be read. Works for the SVG logo too. */
function picture(url: string, type: 'image/jpeg' | 'image/png', maxWidth = 700): Promise<Picture | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || 525;
      const h = img.naturalHeight || 195;
      // Small drawings such as the logo are enlarged so they print sharply
      const scale = url.endsWith('.svg') ? maxWidth / w : Math.min(1, maxWidth / w);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext('2d')!;
      if (type === 'image/jpeg') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      try {
        resolve({ data: canvas.toDataURL(type, 0.85), w: canvas.width, h: canvas.height });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** The largest size that fits the box without stretching. */
const fit = (p: Picture, maxW: number, maxH: number) => {
  const scale = Math.min(maxW / p.w, maxH / p.h);
  return { w: p.w * scale, h: p.h * scale };
};

const text = (doc: jsPDF, value: string, x: number, y: number, size: number, style: 'normal' | 'bold' = 'normal', color = INK, align: 'left' | 'center' | 'right' = 'left') => {
  doc.setFont('helvetica', style).setFontSize(size).setTextColor(...color);
  doc.text(value, x, y, { align });
};

/** Logo on the left; company name, tagline and contacts against the right edge; a rule underneath. */
function header(doc: jsPDF, profile: CompanyProfile, logo: Picture | null, accent: [number, number, number]) {
  if (logo) {
    const size = fit(logo, 52, 19);
    doc.addImage(logo.data, 'PNG', M, 9, size.w, size.h, 'logo', 'FAST');
  }
  const right = PAGE_W - M;
  text(doc, profile.legalName, right, 12.5, 15, 'bold', INK, 'right');
  if (profile.tagline) text(doc, profile.tagline, right, 17.5, 9.5, 'normal', accent, 'right');
  // The made-up number that stands in until a real one is saved is never printed
  const phone = /0{7}/.test(profile.phone ?? '') ? '' : profile.phone;
  [profile.email, profile.website, phone].filter(Boolean).forEach((line, i) => text(doc, line!, right, 22.5 + i * 4.3, 9, 'normal', INK, 'right'));
  doc.setDrawColor(...accent).setLineWidth(0.4).line(M, 33, right, 33);
}

function footer(doc: jsPDF, profile: CompanyProfile, page: number, pages: number) {
  const y = PAGE_H - 10;
  doc.setDrawColor(...LINE).setLineWidth(0.3).line(M, y - 4.5, PAGE_W - M, y - 4.5);
  text(doc, [profile.address, profile.city].filter(Boolean).join(', '), M, y, 7.5, 'normal', GREY);
  text(doc, profile.legalName, PAGE_W / 2, y, 7.5, 'normal', GREY, 'center');
  text(doc, `Page ${page} of ${pages}`, PAGE_W - M, y, 7.5, 'bold', INK, 'right');
}

export interface InspectionReport {
  company: string;
  site: string;
  date: string;
  documentNo: string;
  address?: string;
  preparedBy?: string;
  findings: Finding[];
}

/** 2026-12-17 as 17-12-2026 */
const dmy = (day: string) => day.slice(0, 10).split('-').reverse().join('-');

/** Report name, client and writer on the left; document number and date in a box on the right. First page only. */
function titleBlock(doc: jsPDF, accent: [number, number, number], { company, site, address, date, documentNo, preparedBy }: InspectionReport) {
  const title = 'Gap Analysis Report';
  text(doc, title, M, 45, 22, 'bold');
  doc.setDrawColor(...accent).setLineWidth(1).line(M, 48, M + doc.getTextWidth(title), 48);
  text(doc, `Client Company: ${company}`, M, 55, 11, 'normal', GREY);
  text(doc, `Site: ${site}`, M, 60.5, 11, 'normal', GREY);
  if (address) {
    doc.setFont('helvetica', 'normal').setFontSize(11);
    text(doc, (doc.splitTextToSize(`Address: ${address}`, 180) as string[])[0], M, 66, 11, 'normal', GREY);
  }
  if (preparedBy) {
    doc.setFont('helvetica', 'italic').setFontSize(10).setTextColor(...INK);
    doc.text(`Prepared by: ${preparedBy}`, M, address ? 71.5 : 66);
  }

  const w = 80;
  const x = PAGE_W - M - w;
  doc.setFillColor(247, 247, 247).setDrawColor(...LINE).setLineWidth(0.3).rect(x, 40, w, 22, 'FD');
  text(doc, 'Document No.', x + 5, 48.5, 10, 'normal', GREY);
  text(doc, documentNo, x + w - 5, 48.5, 10, 'bold', INK, 'right');
  text(doc, 'Date', x + 5, 56.5, 10, 'normal', GREY);
  text(doc, dmy(date), x + w - 5, 56.5, 10, 'bold', INK, 'right');
}

export async function buildInspectionPdf(report: InspectionReport): Promise<{ blob: Blob; fileName: string }> {
  const { company, site, date, findings } = report;
  await companyProfile.refresh();
  const profile = companyProfile.get();
  const accent = rgb(profile.accentColor || DEFAULT_ACCENT_COLOR);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logo = await picture(profile.logoUrl || '/ik_logo.svg', 'image/png');

  const images = new Map<string, Picture[]>();
  for (const f of findings) images.set(f.id, (await Promise.all(f.photos.slice(0, 3).map((url) => picture(url, 'image/jpeg')))).filter((p): p is Picture => Boolean(p)));

  titleBlock(doc, accent, report);

  // ---------- Findings ----------
  const columns: [string, number][] = [
    ['S.No', 11], ['Department', 24], ['Location', 23], ['Observation', 34], ['Pictorial view', 32], ['Risk', 28],
    ['Recommendation', 35], ['Gap found', 22], ['Fix date', 22], ['Class', 19], ['Responsibility', 27],
  ];
  // One list, numbered in the order shown on screen
  const body = findings.map((f, i) => [i + 1, f.department || '-', f.location || '-', f.observation || '-', images.get(f.id)!.length ? '' : '-', f.risk || '-', f.recommendation || '-', f.foundDate ? dmy(f.foundDate) : '-', f.fixedDate ? dmy(f.fixedDate) : 'Open', f.severity, f.responsibility]);

  autoTable(doc, {
    startY: report.address ? 76 : 71,
    margin: { left: M, right: M, top: HEADER_H, bottom: FOOTER_H },
    theme: 'grid',
    head: [columns.map(([label]) => label)],
    body: (body.length ? body : [[{ content: 'No findings recorded.', colSpan: columns.length, styles: { halign: 'center' } }]]) as never,
    styles: { font: 'helvetica', fontSize: 9.5, cellPadding: 2, textColor: INK, lineColor: LINE, lineWidth: 0.2, halign: 'center', valign: 'middle', overflow: 'linebreak' },
    headStyles: { fillColor: [38, 38, 38], textColor: 255, fontStyle: 'bold', fontSize: 9, halign: 'center', valign: 'middle' },
    columnStyles: Object.fromEntries(columns.map(([, cellWidth], i) => [i, { cellWidth }])),
    rowPageBreak: 'avoid',
    didParseCell: (data) => {
      const f = data.section === 'body' ? findings[data.row.index] : null;
      if (!f) return;
      const count = images.get(f.id)!.length;
      if (count && data.column.index === 4) data.cell.styles.minCellHeight = count * (PHOTO_H + 1.5) + 2;
      if (data.column.index === 8 && !f.fixedDate) Object.assign(data.cell.styles, { textColor: SEVERITY.Severe, fontStyle: 'bold' });
      if (data.column.index === 9) Object.assign(data.cell.styles, { textColor: SEVERITY[f.severity], fontStyle: 'bold' });
    },
    didDrawCell: (data) => {
      const f = data.section === 'body' ? findings[data.row.index] : null;
      if (!f || data.column.index !== 4) return;
      const list = images.get(f.id)!;
      const top = data.cell.y + (data.cell.height - list.length * (PHOTO_H + 1.5) + 1.5) / 2;
      list.forEach((p, i) => {
        const size = fit(p, data.cell.width - 3, PHOTO_H);
        doc.addImage(p.data, 'JPEG', data.cell.x + (data.cell.width - size.w) / 2, top + i * (PHOTO_H + 1.5), size.w, size.h);
      });
    },
  });

  // Header and footer go on last, when the number of pages is known
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    header(doc, profile, logo, accent);
    footer(doc, profile, page, pages);
  }
  doc.setProperties({ title: `Gap analysis report: ${company}, ${site}`, author: profile.legalName });
  return { blob: doc.output('blob'), fileName: `Gap_Analysis_${company}_${site}_${date}.pdf`.replace(/[^\w.-]+/g, '_') };
}
