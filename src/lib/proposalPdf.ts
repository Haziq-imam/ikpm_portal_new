// IKPM letterhead and proposal / quotation PDFs.
import jsPDF from 'jspdf';
import { autoTable, type UserOptions } from 'jspdf-autotable';
import { formatDate } from './formatters';
import { companyProfile, DEFAULT_ACCENT_COLOR, DEFAULT_BRAND_COLOR, type CompanyProfile } from '../services/companyProfile';
import { planPricing } from './proposalPlan';
import { fillTemplate } from './templateFill';
import { documentTemplates } from '../services/documentTemplates';
import type { ProposalDoc as Proposal } from './proposalDoc';

type RGB = [number, number, number];
// Everything else is neutral grey, so the documents read as charcoal and red only
const INK: RGB = [51, 51, 51];
const MUTED: RGB = [102, 102, 102];
const RULE: RGB = [224, 224, 224];
const TINT: RGB = [246, 246, 246];
const SIGN_LINE: RGB = [140, 140, 140];
const BACKGROUND_MAX_W = 110; // mm, centred on every page
const BACKGROUND_MAX_H = 140;
const DEFAULT_BACKGROUND_OPACITY = 8; // percent

const hexToRgb = (hex: string | undefined, fallback: string): RGB => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex?.trim() || '') ?? /^#?([0-9a-f]{6})$/i.exec(fallback)!;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** Mobile numbers open WhatsApp; any other number (landline, UAN) opens the phone dialler. */
export function phoneLink(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const mobile = /^(?:92|0)?(3\d{9})$/.exec(digits);
  return mobile ? `https://wa.me/92${mobile[1]}` : `tel:${phone.startsWith('+') ? '+' : ''}${digits}`;
}

const websiteLink = (site: string) => (/^https?:\/\//i.test(site) ? site : `https://${site}`);

const serviceAreasOf = (p: CompanyProfile) => (p.serviceAreas ?? []).map((a) => a.trim()).filter(Boolean);

const lighten = (c: RGB, amount: number): RGB => c.map((v) => Math.round(v + (255 - v) * amount)) as RGB;

const PAGE_W = 210;
const PAGE_H = 297;
const M = 14; // side margin
const CONTENT_W = PAGE_W - M * 2;
// Taller than the footer needs: most printers can't print the last 5 mm or so of the paper, and
// "actual size" printing cuts it off. Nothing in the footer comes closer than 10 mm to the edge.
const FOOTER_H = 28;
const SIGN_LINE_W = 60; // a signature line is this long at most, however few blocks share the row
// Pagination: the area content may use on a page
const PAGE_TOP = 20;
const PAGE_LIMIT = PAGE_H - FOOTER_H - 6;
const PAGE_ROOM = PAGE_LIMIT - PAGE_TOP;
const FOOTER_ADDRESS_W = 66;
const OFFER_TEXT_SIZE = 10;
const LETTERHEAD_NAME_SIZE = 11;
const LETTERHEAD_TAGLINE_SIZE = 7;
const LETTERHEAD_CONTACT_SIZE = 7.8;
const HEADER_RIGHT = PAGE_W - M; // the letterhead, its rule and the footer line up with the content on both sides
const LIST_GUTTER = 8;
const LIST_MARKER_SCALE = 0.9; // bold digits read bigger than the text beside them, so numbers are lighter and slightly smaller
const AREAS_PER_LINE = 4; // footer: more than twice this many areas widens the lines
const MIN_TABLE_START = 28; // a table too long for one page starts only with room for its head and first rows

const money = (n: number | undefined) =>
  (n ?? 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pkr = (n: number | undefined) => `PKR ${money(n)}`;

interface Img { data: string; w: number; h: number }

const imageCache = new Map<string, Promise<Img | null>>();

function rasterize(src: string, maxPx: number, format: 'image/png' | 'image/jpeg'): Promise<Img | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const ratio = Math.min(1, maxPx / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(1, Math.round((img.naturalWidth || maxPx) * ratio));
        const h = Math.max(1, Math.round((img.naturalHeight || maxPx) * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d')!;
        if (format === 'image/jpeg') {
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ data: canvas.toDataURL(format, 0.82), w, h });
      } catch {
        resolve(null); // tainted canvas (no CORS) or decode error
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Smaller Cloudinary rendition for embedding (keeps PDFs light). */
const cloudinaryThumb = (url: string, w: number) =>
  /res\.cloudinary\.com\/.+\/image\/upload\//.test(url) ? url.replace('/image/upload/', `/image/upload/c_limit,w_${w},q_auto,f_jpg/`) : url;

function loadImage(url: string, maxPx = 900, format: 'image/png' | 'image/jpeg' = 'image/jpeg') {
  const key = `${url}|${maxPx}|${format}`;
  if (!imageCache.has(key)) imageCache.set(key, rasterize(format === 'image/jpeg' ? cloudinaryThumb(url, maxPx) : url, maxPx, format));
  return imageCache.get(key)!;
}

const loadLogo = (p: CompanyProfile) => loadImage(p.logoUrl || '/ik_logo.svg', 700, 'image/png');

// ---------------------------------------------------------------------------
// Document builder
// ---------------------------------------------------------------------------
interface Party {
  heading: string;
  name: string;
  lines: (string | undefined | false)[];
}

interface MetaRow {
  label: string;
  value: string;
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowThousand(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${ONES[h]} Hundred`);
  if (r) parts.push(r < 20 ? ONES[r] : `${TENS[Math.floor(r / 10)]}${r % 10 ? ` ${ONES[r % 10]}` : ''}`);
  return parts.join(' ');
}

function amountInWords(amount: number): string {
  const rupees = Math.floor(Math.abs(amount));
  const paisa = Math.round((Math.abs(amount) - rupees) * 100);
  if (rupees === 0 && paisa === 0) return 'Rupees Zero Only';
  let n = rupees;
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${belowThousand(crore)} Crore`);
  if (lakh) parts.push(`${belowThousand(lakh)} Lakh`);
  if (thousand) parts.push(`${belowThousand(thousand)} Thousand`);
  if (n) parts.push(belowThousand(n));
  return `Rupees ${parts.join(' ') || 'Zero'}${paisa ? ` and ${belowThousand(paisa)} Paisa` : ''} Only`;
}

class DocBuilder {
  doc: jsPDF;
  y = 0;
  private profile: CompanyProfile;
  private logo: Img | null;
  private title: string;
  private ref: string;
  private watermark?: string;
  private qr: Img | null;
  private background: Img | null;
  /** Headings and lead-in text waiting to be placed on the same page as whatever follows them. */
  private pending: { h: number; draw: () => void }[] = [];
  /** Room to keep below the next table, so its totals stay with it. */
  private reserveBelowTable = 0;
  navy: RGB;
  brand: RGB;
  brandTint: RGB;

  constructor(opts: { profile: CompanyProfile; logo: Img | null; title: string; ref: string; watermark?: string; qr?: Img | null; background?: Img | null }) {
    this.doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    this.profile = opts.profile;
    this.logo = opts.logo;
    this.title = opts.title;
    this.ref = opts.ref;
    this.watermark = opts.watermark;
    this.qr = opts.qr ?? null;
    this.background = opts.background ?? null;
    this.navy = hexToRgb(opts.profile.brandColor, DEFAULT_BRAND_COLOR);
    this.brand = hexToRgb(opts.profile.accentColor, DEFAULT_ACCENT_COLOR);
    this.brandTint = lighten(this.brand, 0.92);
    this.doc.setProperties({ title: `${opts.title} ${opts.ref}`, author: opts.profile.legalName, creator: `${opts.profile.shortName || opts.profile.legalName} documents` });
    this.doc.setLineHeightFactor(1.35);
  }

  private color(c: RGB, kind: 'text' | 'fill' | 'draw' = 'text') {
    if (kind === 'text') this.doc.setTextColor(c[0], c[1], c[2]);
    else if (kind === 'fill') this.doc.setFillColor(c[0], c[1], c[2]);
    else this.doc.setDrawColor(c[0], c[1], c[2]);
  }

  font(size: number, style: 'normal' | 'bold' | 'italic' = 'normal', c: RGB = INK) {
    this.doc.setFont('helvetica', style);
    this.doc.setFontSize(size);
    this.color(c);
  }

  /** Right-aligned line made of pieces; a piece with a url is a clickable link in the PDF. */
  private linkedLine(pieces: { text: string; url?: string }[], right: number, y: number) {
    // Letter by letter: the PDF prints without the pair tightening that measuring a whole word assumes
    const widthOf = (t: string) => [...t].reduce((w, ch) => w + this.doc.getTextWidth(ch), 0);
    let x = right - pieces.reduce((w, piece) => w + widthOf(piece.text), 0);
    pieces.forEach(({ text, url }) => {
      const w = widthOf(text);
      this.doc.text(text, x, y);
      if (url) this.doc.link(x, y - 3, w, 4, { url });
      x += w;
    });
  }

  /**
   * Letterhead on the first page: logo on the left; company name, a one-line tagline and clickable
   * contacts aligned to the right corner, none wider than the name; a full-width rule underneath.
   */
  letterhead() {
    const p = this.profile;
    const top = 11;
    const right = HEADER_RIGHT;
    let logoW = 0;
    if (this.logo) {
      const scale = Math.min(52 / this.logo.w, 19 / this.logo.h);
      logoW = this.logo.w * scale;
      this.doc.addImage(this.logo.data, 'PNG', M, top, logoW, this.logo.h * scale, 'company-logo', 'FAST');
    }

    this.font(LETTERHEAD_NAME_SIZE, 'bold', this.navy);
    const nameW = Math.min(this.doc.getTextWidth(p.legalName), right - M - logoW - 6);
    this.doc.text(p.legalName, right, top + 3.5, { align: 'right', maxWidth: nameW });

    /** The largest font size (up to `size`) that keeps a line within the name's width. */
    const fit = (text: string, size: number) => {
      let fitted = size;
      this.doc.setFontSize(fitted);
      while (fitted > 4.5 && this.doc.getTextWidth(text) > nameW) {
        fitted -= 0.1;
        this.doc.setFontSize(fitted);
      }
    };

    // The tagline stays on one line, printed smaller to fit under the name
    this.font(LETTERHEAD_TAGLINE_SIZE, 'normal', this.brand);
    fit(p.tagline, LETTERHEAD_TAGLINE_SIZE);
    this.doc.text(p.tagline, right, top + 7, { align: 'right' });

    const numbers = [p.mobile, p.phone].filter(Boolean) as string[];
    const contactLines: { text: string; url?: string }[][] = [
      p.email ? [{ text: p.email, url: `mailto:${p.email}` }] : [],
      p.website ? [{ text: p.website, url: websiteLink(p.website) }] : [],
      numbers.flatMap((n, i) => [...(i ? [{ text: '  |  ' }] : []), { text: n, url: phoneLink(n) }]),
    ].filter((line) => line.length);
    let y = top + 11.6;
    contactLines.forEach((pieces) => {
      this.font(LETTERHEAD_CONTACT_SIZE, 'normal', INK);
      fit(pieces.map((piece) => piece.text).join(''), LETTERHEAD_CONTACT_SIZE);
      this.linkedLine(pieces, right, y);
      y += 4.3;
    });

    const ruleY = Math.max(top + 21, y - 2.2);
    this.color(this.brand, 'draw');
    this.doc.setLineWidth(0.4);
    this.doc.line(PAGE_W - right, ruleY, right, ruleY);
    this.y = ruleY + 8;
  }

  /** NTN, STRN and licence numbers in one small line under the letterhead, for commercial documents. */
  registrationLine() {
    const p = this.profile;
    const line = [p.ntn && `NTN: ${p.ntn}`, p.strn && `STRN: ${p.strn}`, p.provincialTaxNo, p.pcoLicense && `PCO Licence: ${p.pcoLicense}`]
      .filter(Boolean).join('   ·   ');
    if (!line) return;
    this.font(7, 'normal', MUTED);
    this.doc.text(line, PAGE_W - M, this.y - 4.4, { align: 'right', maxWidth: CONTENT_W });
    this.y += 1.5;
  }

  /** Width of text as printed: letter by letter, with the given letter spacing. */
  private printedWidth(text: string, charSpace = 0) {
    return [...text].reduce((w, ch) => w + this.doc.getTextWidth(ch), 0) + (text.length - 1) * charSpace;
  }

  /** Large centred title, underlined for its full length (formal letters). */
  centeredTitle(text: string) {
    const heading = text.toUpperCase();
    this.font(18, 'bold', this.navy);
    const w = this.printedWidth(heading, 0.4);
    const x = (PAGE_W - w) / 2;
    this.doc.text(heading, x, this.y + 3, { charSpace: 0.4 });
    this.color(this.brand, 'fill');
    this.doc.rect(x, this.y + 5.6, w, 0.7, 'F');
    this.y += 15;
  }

  /** Addressee card, matching the cards on invoices: who it is to on the left, the date on the right. */
  letterCard(name: string, detail: string | undefined, date: string) {
    const h = detail ? 19 : 14.5;
    const dateW = 42;
    const x = M + 4.5;
    this.color(RULE, 'draw');
    this.color(TINT, 'fill');
    this.doc.roundedRect(M, this.y, CONTENT_W, h, 1.5, 1.5, 'FD');
    this.color(this.brand, 'fill');
    this.doc.rect(M, this.y + 2, 0.9, h - 4, 'F');

    this.font(7.5, 'bold', this.brand);
    this.doc.text('TO', x, this.y + 5, { charSpace: 0.3 });
    this.doc.text('DATE', PAGE_W - M - 4.5, this.y + 5, { align: 'right' });
    this.font(11, 'bold', this.navy);
    this.doc.text(name, x, this.y + 10.5, { maxWidth: CONTENT_W - dateW - 12 });
    if (detail) {
      this.font(10, 'normal', INK);
      this.doc.text(detail, x, this.y + 15.5, { maxWidth: CONTENT_W - dateW - 12 });
    }
    this.font(10.5, 'bold', this.navy);
    this.doc.text(date, PAGE_W - M - 4.5, this.y + 10.5, { align: 'right' });
    this.y += h + 8;
  }

  /** Bold subject line with a thin rule under it. */
  letterSubject(text: string, size = 11) {
    this.font(size, 'bold', this.navy);
    this.doc.text(text, M, this.y);
    this.color(RULE, 'draw');
    this.doc.setLineWidth(0.3);
    this.doc.line(M, this.y + 2, PAGE_W - M, this.y + 2);
    this.y += 8;
  }

  /** Formal body text: justified to both margins with open line spacing. Stays whole when it fits on a page. */
  letterParagraph(text: string, size = 11, withNext = false) {
    const FACTOR = 1.5;
    const lh = (size * FACTOR * 25.4) / 72;
    const gap = 3.5;
    this.font(size, 'normal', INK);
    const lines = this.doc.splitTextToSize(text, CONTENT_W) as string[];
    const h = lines.length * lh + gap;
    const draw = () => {
      this.font(size, 'normal', INK);
      this.doc.setLineHeightFactor(FACTOR);
      this.doc.text(lines, M, this.y, { align: 'justify', maxWidth: CONTENT_W });
      this.doc.setLineHeightFactor(1.35);
      this.y += h;
    };
    if (withNext) return this.keepWithNext(h, draw);
    this.ensureWhole(h);
    draw();
  }

  /** Large document title with a reference box on the right. */
  titleBand(meta: MetaRow[], subtitle?: string, rowH = 5.6) {
    const startY = this.y;
    const heading = this.title.toUpperCase();
    let titleSize = 19;
    this.font(titleSize, 'bold', this.navy);
    while (titleSize > 12 && this.doc.getTextWidth(heading) + heading.length * 0.4 > CONTENT_W - 74 - 6) {
      titleSize -= 0.5;
      this.font(titleSize, 'bold', this.navy);
    }
    this.doc.text(heading, M, startY + 6, { charSpace: 0.4 });
    // The underline runs the full length of the title
    const titleW = this.printedWidth(heading, 0.4);
    this.color(this.brand, 'fill');
    this.doc.rect(M, startY + 8.4, titleW, 0.9, 'F');
    if (subtitle) {
      this.font(8.5, 'normal', MUTED);
      this.doc.text(subtitle, M, startY + 13, { maxWidth: 100 });
    }

    const boxW = 74;
    const x = PAGE_W - M - boxW;
    const h = meta.length * rowH + 3;
    this.color(TINT, 'fill');
    this.color(RULE, 'draw');
    this.doc.roundedRect(x, startY - 1, boxW, h, 1.5, 1.5, 'FD');
    meta.forEach((m, i) => {
      const yy = startY + 2 + rowH * 0.6 + i * rowH;
      this.font(7.5, 'normal', MUTED);
      this.doc.text(m.label, x + 3.5, yy);
      this.font(8.5, 'bold', INK);
      this.doc.text(m.value, x + boxW - 3.5, yy, { align: 'right', maxWidth: boxW - 30 });
    });
    this.y = Math.max(startY + (subtitle ? 18 : 13), startY + h + 3);
  }

  /** Two side-by-side cards (e.g. Bill To / Service Site). */
  parties(left: Party, right?: Party) {
    const gap = 6;
    const w = right ? (CONTENT_W - gap) / 2 : CONTENT_W;
    const NAME_LH = 4.4;
    const measure = (p: Party) => {
      this.font(10, 'bold', this.navy);
      const nameLines = this.doc.splitTextToSize(p.name, w - 8) as string[];
      this.font(8.3, 'normal', INK);
      const lines = p.lines.filter(Boolean).flatMap((l) => this.doc.splitTextToSize(String(l), w - 8) as string[]);
      return { nameLines, lines, h: 13 + (nameLines.length - 1) * NAME_LH + lines.length * 3.9 };
    };
    const L = measure(left);
    const R = right ? measure(right) : { nameLines: [] as string[], lines: [] as string[], h: 0 };
    const h = Math.max(L.h, R.h);
    this.ensure(h + 4);

    const card = (p: Party, nameLines: string[], lines: string[], x: number) => {
      this.color(RULE, 'draw');
      this.color([255, 255, 255], 'fill');
      this.doc.roundedRect(x, this.y, w, h, 1.5, 1.5, 'FD');
      this.color(this.brand, 'fill');
      this.doc.rect(x, this.y + 2, 0.9, h - 4, 'F');
      this.font(7, 'bold', this.brand);
      this.doc.text(p.heading.toUpperCase(), x + 4.5, this.y + 5, { charSpace: 0.3 });
      this.font(10, 'bold', this.navy);
      nameLines.forEach((l, i) => this.doc.text(l, x + 4.5, this.y + 10 + i * NAME_LH));
      this.font(8.3, 'normal', INK);
      const linesY = this.y + 14.5 + (nameLines.length - 1) * NAME_LH;
      lines.forEach((l, i) => this.doc.text(l, x + 4.5, linesY + i * 3.9));
    };
    card(left, L.nameLines, L.lines, M);
    if (right) card(right, R.nameLines, R.lines, M + w + gap);
    this.y += h + 6;
  }

  /** Holds a block back until the next content is placed, so the two end up on the same page. */
  private keepWithNext(h: number, draw: () => void) {
    this.pending.push({ h, draw });
  }

  private get pendingHeight() {
    return this.pending.reduce((sum, p) => sum + p.h, 0);
  }

  /** Keeps a whole block on one page when it can fit on one; a longer block simply flows. */
  private ensureWhole(h: number) {
    if (h + this.pendingHeight <= PAGE_ROOM) this.ensure(h);
  }

  /** Section heading: always lands on the same page as the content under it. */
  section(title: string) {
    this.keepWithNext(8, () => {
      this.y += 2;
      this.font(9, 'bold', this.navy);
      this.doc.text(title.toUpperCase(), M, this.y, { charSpace: 0.3 });
      this.color(RULE, 'draw');
      this.doc.setLineWidth(0.3);
      this.doc.line(M, this.y + 1.8, PAGE_W - M, this.y + 1.8);
      this.y += 6;
    });
  }

  /** A paragraph stays whole when it fits on a page. `withNext` keeps it with the content that follows. */
  paragraph(text: string, size = 8.6, c: RGB = INK, withNext = false) {
    if (!text) return;
    this.font(size, 'normal', c);
    const lines = this.doc.splitTextToSize(text, CONTENT_W) as string[];
    const lh = size * 0.47;
    const h = lines.length * lh + 2;
    const draw = () => {
      lines.forEach((l) => {
        this.ensure(lh);
        this.font(size, 'normal', c);
        this.doc.text(l, M, this.y);
        this.y += lh;
      });
      this.y += 2;
    };
    if (withNext && h <= PAGE_ROOM) return this.keepWithNext(h, draw);
    this.ensureWhole(h);
    draw();
  }

  /** Numbered list (terms & conditions): numbers centred in a gutter, text aligned beside them. */
  numbered(items: string[], size = 8) {
    this.list(items.filter((t) => t.trim()).map((t, i) => ({ marker: `${i + 1}.`, lead: '', body: t.trim() })), size);
    this.y += 2;
  }

  /** Lettered list: (a), (b), (c)… */
  lettered(items: string[], size = 8) {
    this.list(items.filter((t) => t.trim()).map((t, i) => ({ marker: `(${String.fromCharCode(97 + (i % 26))})`, lead: '', body: t.trim() })), size);
    this.y += 2;
  }


  /** Measures a list so it can stay whole, then draws it. A list too long for one page flows, never mid-item. */
  private list(items: { marker: string; lead: string; body: string }[], size: number) {
    const laid = items.map((it) => ({ ...it, ...this.layoutListItem(it.lead, it.body, size) }));
    this.ensureWhole(laid.reduce((sum, it) => sum + it.h, 0));
    laid.forEach((it) => this.listItem(it, size));
  }

  private layoutListItem(lead: string, body: string, size: number) {
    // Viewers often substitute a slightly wider font: keep clear of the right margin
    const width = CONTENT_W - LIST_GUTTER - 1.5;
    const lh = size * 0.47;
    this.font(size, 'bold', INK);
    const leadW = lead ? this.doc.getTextWidth(lead) + 0.7 : 0;
    this.font(size, 'normal', INK);
    // The first line is shorter by the width of the bold lead-in
    const words = body.split(/\s+/);
    let first = '';
    let used = 0;
    for (const word of words) {
      const next = first ? `${first} ${word}` : word;
      if (leadW + this.doc.getTextWidth(next) > width) break;
      first = next;
      used += 1;
    }
    const rest = (this.doc.splitTextToSize(words.slice(used).join(' '), width) as string[]).filter(Boolean);
    return { leadW, first, rest, lh, h: (rest.length + 1) * lh + 1.6 };
  }

  /** One list row: marker centred in the gutter, optional bold lead-in, then the text. Never split across pages. */
  private listItem(it: { marker: string; lead: string; leadW: number; first: string; rest: string[]; lh: number; h: number }, size: number) {
    const x = M + LIST_GUTTER;
    this.ensure(it.h);
    this.font(size * LIST_MARKER_SCALE, 'normal', this.brand);
    this.doc.text(it.marker, M + LIST_GUTTER / 2 - 0.5, this.y, { align: 'center' });
    if (it.lead) {
      this.font(size, 'bold', this.navy);
      this.doc.text(it.lead, x, this.y);
    }
    this.font(size, 'normal', INK);
    this.doc.text(it.first, x + it.leadW, this.y);
    it.rest.forEach((l, i) => this.doc.text(l, x, this.y + (i + 1) * it.lh));
    this.y += it.h;
  }

  /** Small bold heading inside a section (e.g. "A. Rodent control"). */
  subheading(text: string, size = 8.8) {
    const h = size * 0.52;
    this.keepWithNext(h, () => {
      this.font(size, 'bold', this.navy);
      this.doc.text(text, M, this.y);
      this.y += h;
    });
  }

  /** Label / value grid, two columns. Stays whole when it fits on a page. */
  keyValues(rows: [string, string | undefined][], cols = 2) {
    const items = rows.filter(([, v]) => v);
    const colW = CONTENT_W / cols;
    const LH = 4;
    const grid: { row: typeof items; wrapped: string[][]; h: number }[] = [];
    for (let i = 0; i < items.length; i += cols) {
      const row = items.slice(i, i + cols);
      this.font(8.6, 'bold', INK);
      const wrapped = row.map(([, v]) => this.doc.splitTextToSize(String(v), colW - 4) as string[]);
      grid.push({ row, wrapped, h: 5 + Math.max(...wrapped.map((w) => w.length)) * LH });
    }
    this.ensureWhole(grid.reduce((sum, g) => sum + g.h, 0));
    grid.forEach(({ row, wrapped, h }) => {
      this.ensure(h);
      row.forEach(([k], j) => {
        const x = M + j * colW;
        this.font(7, 'normal', MUTED);
        this.doc.text(k.toUpperCase(), x, this.y, { charSpace: 0.2 });
        this.font(8.6, 'bold', INK);
        wrapped[j].forEach((l, n) => this.doc.text(l, x, this.y + 4 + n * LH));
      });
      this.y += h;
    });
    this.y += 1;
  }

  /** Keeps room under the next table for what belongs with it, such as its totals. */
  keepRoomBelowNextTable(h: number) {
    this.reserveBelowTable = h;
  }

  table(head: string[], body: (string | number)[][], opts: Partial<UserOptions> = {}) {
    // Professional alignment for every table: headers, serial numbers and short codes centred, money
    // and numbers right-aligned so they add up by eye, text left. A table's own columnStyles win.
    const rows = body.map((r) => r.map((c) => (typeof c === 'number' ? String(c) : c)));
    const given = (opts.columnStyles ?? {}) as Record<number, { halign?: 'left' | 'center' | 'right'; cellWidth?: number | 'auto' | 'wrap' }>;
    const numeric = (v: unknown) => typeof v === 'string' && v.trim() !== '' && /^(PKR\s*)?[-+]?[\d,]+(\.\d+)?\s*%?$|^[-–—]$/.test(v.trim());
    const alignOf = (h: string, col: number): 'left' | 'center' | 'right' => {
      const t = h.trim().toLowerCase();
      if (/^(#|no\.?|s\.?\s?no\.?|sr\.?(\s?no\.?)?)$/.test(t)) return 'center';
      if (/(pkr|amount|rate|price|total|value|balance|paid|charges|cost|sales tax|wht|net|gross|incl\.|excl\.)/.test(t)) return 'right';
      if (/^(qty|quantity|unit|units|%|tax %|visits?|frequency|date|status|time|sq\s?ft|area)\b/.test(t)) return 'center';
      const cells = rows.map((r) => r[col]).filter((c) => c !== undefined && String(c).trim() !== '');
      return cells.length > 0 && cells.every(numeric) ? 'right' : 'left';
    };
    const columnStyles: Record<number, object> = {};
    head.forEach((h, i) => {
      columnStyles[i] = {
        ...(/^(#|no\.?|sr\.?)$/i.test(h.trim()) && given[i]?.cellWidth === undefined ? { cellWidth: 9 } : {}),
        ...given[i],
        halign: given[i]?.halign ?? alignOf(h, i),
      };
    });
    const userParse = opts.didParseCell;
    const options: UserOptions = {
      head: [head],
      body: rows,
      margin: { left: M, right: M, top: 20, bottom: FOOTER_H + 6 },
      theme: 'grid',
      rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: 8.2, cellPadding: { top: 2.2, bottom: 2.2, left: 2.5, right: 2.5 }, textColor: INK, lineColor: RULE, lineWidth: 0.2, valign: 'middle', overflow: 'linebreak' },
      headStyles: { fillColor: this.navy, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.8, lineColor: this.navy, valign: 'middle' },
      alternateRowStyles: { fillColor: TINT },
      ...opts,
      columnStyles,
      didParseCell: (data) => {
        if (data.section === 'head') data.cell.styles.halign = 'center';
        userParse?.(data);
      },
    };

    // A trial run off-screen gives the table's real height, so it can move to a new page whole.
    const probe = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    autoTable(probe, { ...options, startY: PAGE_TOP, willDrawCell: undefined, didDrawCell: undefined, didDrawPage: undefined });
    const fitsOnePage = probe.getNumberOfPages() === 1;
    const tableH = ((probe as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? PAGE_TOP) - PAGE_TOP;
    const below = this.reserveBelowTable;
    this.reserveBelowTable = 0;
    if (!fitsOnePage) this.ensure(MIN_TABLE_START);
    else if (tableH + below + this.pendingHeight <= PAGE_ROOM) this.ensure(tableH + below);
    else this.ensure(tableH);

    autoTable(this.doc, { ...options, startY: this.y });
    this.y = ((this.doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? this.y) + 6;
  }

  /** Right-aligned totals box with the amount in words on the left. */
  totals(rows: [string, string][], grand: [string, number], words = true) {
    const boxW = 82;
    const x = PAGE_W - M - boxW;
    const rowH = 5.8;
    const ww = CONTENT_W - boxW - 8;
    this.font(8.6, 'bold', this.navy);
    const wordLines = words ? (this.doc.splitTextToSize(amountInWords(grand[1]), ww - 7) as string[]) : [];
    const h = Math.max(rows.length * rowH + 11, wordLines.length * 4.3 + 11);
    this.ensure(h + 4);
    const top = this.y;
    rows.forEach(([k, v], i) => {
      const yy = top + 4 + i * rowH;
      this.font(8.4, 'normal', MUTED);
      this.doc.text(k, x + 3, yy);
      this.font(8.6, 'normal', INK);
      this.doc.text(v, PAGE_W - M - 3, yy, { align: 'right' });
    });
    const gy = top + rows.length * rowH + 1.5;
    this.color(this.navy, 'fill');
    this.doc.roundedRect(x, gy, boxW, 8.5, 1.2, 1.2, 'F');
    this.font(9.2, 'bold', [255, 255, 255]);
    this.doc.text(grand[0], x + 3, gy + 5.6);
    this.doc.text(pkr(grand[1]), PAGE_W - M - 3, gy + 5.6, { align: 'right' });

    if (words) {
      this.color(this.brandTint, 'fill');
      this.doc.roundedRect(M, top + 1, ww, h - 2, 1.2, 1.2, 'F');
      this.font(7, 'bold', this.brand);
      this.doc.text('AMOUNT IN WORDS', M + 3.5, top + 6, { charSpace: 0.3 });
      this.font(8.6, 'bold', this.navy);
      wordLines.forEach((l, i) => this.doc.text(l, M + 3.5, top + 11 + i * 4.3));
    }
    this.y = top + h + 6;
  }

  /** Bordered note box (bank details, important notes). `withNext` keeps it with the content that follows. */
  noteBox(heading: string, lines: string[], tint: RGB = TINT, withNext = false) {
    const clean = lines.filter(Boolean);
    if (!clean.length) return;
    this.font(8.2, 'normal', INK);
    const wrapped = clean.flatMap((l) => this.doc.splitTextToSize(l, CONTENT_W - 8) as string[]);
    const h = 8 + wrapped.length * 3.9;
    const draw = () => {
      this.color(tint, 'fill');
      this.color(RULE, 'draw');
      this.doc.roundedRect(M, this.y, CONTENT_W, h, 1.5, 1.5, 'FD');
      this.font(7, 'bold', this.brand);
      this.doc.text(heading.toUpperCase(), M + 4, this.y + 4.8, { charSpace: 0.3 });
      this.font(8.2, 'normal', INK);
      wrapped.forEach((l, i) => this.doc.text(l, M + 4, this.y + 9 + i * 3.9));
      this.y += h + 5;
    };
    if (withNext) return this.keepWithNext(h + 5, draw);
    this.ensure(h + 3);
    draw();
  }

  /** Line, label, name and note of one signature. Returns the height used below the line. */
  private signatureBlock(x: number, lineY: number, w: number, b: { label: string; name?: string; sub?: string }, scale: number, draw = true): number {
    if (draw) {
      this.color(SIGN_LINE, 'draw');
      this.doc.setLineWidth(0.3);
      this.doc.line(x, lineY, x + w, lineY);
      this.font(7.2 * scale, 'bold', MUTED);
      this.doc.text(b.label.toUpperCase(), x, lineY + 4 * scale, { charSpace: 0.2 });
    }
    let y = lineY + 8.3 * scale;
    if (b.name?.trim()) {
      this.font(8.6 * scale, 'bold', INK);
      (this.doc.splitTextToSize(b.name, w) as string[]).forEach((l) => {
        if (draw) this.doc.text(l, x, y);
        y += 3.9 * scale;
      });
    }
    if (b.sub) {
      this.font(7.5 * scale, 'normal', MUTED);
      (this.doc.splitTextToSize(b.sub, w) as string[]).forEach((l) => {
        if (draw) this.doc.text(l, x, y);
        y += 3.4 * scale;
      });
    }
    return y - lineY;
  }

  /**
   * Signature blocks; an image (e.g. customer signature) can sit above a line. Lines stay a normal
   * signature length and are spread evenly from the left margin to the right margin.
   * `scale` enlarges the text for documents set in larger type.
   */
  signatures(blocks: { label: string; name?: string; sub?: string; image?: Img | null }[], scale = 1) {
    const gap = 10;
    const w = Math.min(SIGN_LINE_W, (CONTENT_W - gap * (blocks.length - 1)) / blocks.length);
    const above = 18 * scale;
    const below = Math.max(...blocks.map((b) => this.signatureBlock(0, 0, w, b, scale, false)));
    this.ensure(above + below + 4);
    const lineY = this.y + above;
    const step = blocks.length > 1 ? (CONTENT_W - w) / (blocks.length - 1) : 0;
    blocks.forEach((b, i) => {
      const x = M + i * step;
      if (b.image) {
        const ih = 14;
        const iw = Math.min(w - 4, (b.image.w / b.image.h) * ih);
        this.doc.addImage(b.image.data, 'PNG', x, lineY - ih - 1, iw, ih, undefined, 'FAST');
      }
      this.signatureBlock(x, lineY, w, b, scale);
    });
    this.y += above + below + 4;
  }

  /**
   * Company stamp block: company authorized-signatory line on the left (with stamp
   * image above it when available) and a client acceptance line on the right.
   */
  stampBlock(stamp: Img | null, clientLabel = 'Accepted by client', attName?: string, attDesignation?: string) {
    this.signatures([
      { label: 'Authorized signatory', sub: `${this.profile.shortName || this.profile.legalName} · signature & stamp`, image: stamp },
      { label: clientLabel, name: attName, sub: attDesignation ? `${attDesignation} · signature, stamp & date` : 'Name, signature, stamp & date' },
    ]);
  }

  /** Photo grid (two per row) with captions. */
  photos(items: { img: Img; caption: string }[]) {
    const gap = 6;
    const w = (CONTENT_W - gap) / 2;
    const h = 62;
    for (let i = 0; i < items.length; i += 2) {
      this.ensure(h + 10);
      items.slice(i, i + 2).forEach((p, j) => {
        const x = M + j * (w + gap);
        this.color(RULE, 'draw');
        this.color(TINT, 'fill');
        this.doc.roundedRect(x, this.y, w, h, 1.5, 1.5, 'FD');
        const scale = Math.min((w - 4) / p.img.w, (h - 4) / p.img.h);
        const iw = p.img.w * scale;
        const ih = p.img.h * scale;
        this.doc.addImage(p.img.data, 'JPEG', x + (w - iw) / 2, this.y + (h - ih) / 2, iw, ih, undefined, 'FAST');
        this.font(7.6, 'normal', MUTED);
        this.doc.text(p.caption, x, this.y + h + 4, { maxWidth: w });
      });
      this.y += h + 9;
    }
  }

/** Room left on this page above the footer. */
  roomLeft() {
    return PAGE_LIMIT - this.y;
  }

  /** Height a paragraph of this text takes. */
  paragraphHeight(text: string, size = 8.6) {
    this.font(size, 'normal', INK);
    return (this.doc.splitTextToSize(text, CONTENT_W) as string[]).length * size * 0.47 + 2;
  }

  /**
   * Centred document heading with the details in one strip under it (used where the page is
   * mostly pictures, e.g. the Activity report).
   */
  activityHeader(meta: MetaRow[]) {
    const heading = this.title.toUpperCase();
    this.font(17, 'bold', this.navy);
    this.doc.text(heading, PAGE_W / 2, this.y + 6, { align: 'center', charSpace: 1.6 });
    const tw = this.printedWidth(heading, 1.6);
    this.color(this.brand, 'fill');
    this.doc.rect(PAGE_W / 2 - Math.min(tw, 40) / 2, this.y + 8.6, Math.min(tw, 40), 0.9, 'F');
    this.y += 13;
    const h = 11;
    const cellW = CONTENT_W / meta.length;
    this.color(TINT, 'fill');
    this.color(RULE, 'draw');
    this.doc.roundedRect(M, this.y, CONTENT_W, h, 1.5, 1.5, 'FD');
    meta.forEach((m, i) => {
      const cx = M + cellW * i + cellW / 2;
      if (i) {
        this.color(RULE, 'draw');
        this.doc.line(M + cellW * i, this.y + 2, M + cellW * i, this.y + h - 2);
      }
      this.font(6.8, 'normal', MUTED);
      this.doc.text(m.label.toUpperCase(), cx, this.y + 4.2, { align: 'center', charSpace: 0.2 });
      this.font(8.6, 'bold', INK);
      this.doc.text(m.value, cx, this.y + 8.6, { align: 'center', maxWidth: cellW - 3 });
    });
    this.y += h + 5;
  }

  /**
   * Activity pictures as a collage with every picture whole (never cropped, never stretched).
   * Pictures go in rows (1 | 2 | 3 | 2+2 | 2+3 | 3+3); each row is sized from the pictures' own
   * shapes so it fills the width with only a thin gap between them. When the collage is taller than
   * `maxH` the whole collage is made smaller and centred, so the report stays on one page.
   */
  activityPictures(items: { img: Img; caption: string }[], maxH: number) {
    const pics = items.slice(0, 6).filter((p) => p.img.w > 0 && p.img.h > 0);
    const n = pics.length;
    if (!n) return;
    const g = 2;
    const W = CONTENT_W;
    const pattern = [[], [1], [2], [3], [2, 2], [2, 3], [3, 3]][n];
    let start = 0;
    const rows = pattern.map((count) => {
      const row = pics.slice(start, start + count);
      start += count;
      const aspects = row.map((p) => p.img.w / p.img.h);
      // A single picture is not allowed to grow taller than 110 mm
      const h = Math.min((W - g * (row.length - 1)) / aspects.reduce((x, y) => x + y, 0), row.length === 1 ? 110 : 999);
      return { row, aspects, h };
    });
    const fullH = rows.reduce((sum, r) => sum + r.h, 0) + g * (rows.length - 1);
    const k = Math.max(0.3, Math.min(1, maxH / fullH));
    let y = this.y;
    rows.forEach(({ row, aspects, h }) => {
      const rh = h * k;
      const widths = aspects.map((asp) => asp * rh);
      const rowW = widths.reduce((x, w) => x + w, 0) + g * (row.length - 1);
      let x = M + (W - rowW) / 2;
      row.forEach((p, i) => {
        this.color(RULE, 'draw');
        this.doc.setLineWidth(0.2);
        this.doc.addImage(p.img.data, 'JPEG', x, y, widths[i], rh, undefined, 'FAST');
        this.doc.rect(x, y, widths[i], rh, 'S');
        x += widths[i] + g;
      });
      y += rh + g;
    });
    this.y = y + 3;
  }

  /** Closing line of a system-made document: no signature needed. */
  generatedNote(text = 'This report is computer generated and does not require a signature.') {
    this.ensure(8);
    this.color(RULE, 'draw');
    this.doc.setLineWidth(0.3);
    this.doc.line(M, this.y, PAGE_W - M, this.y);
    this.font(7.5, 'italic', MUTED);
    this.doc.text(text, PAGE_W / 2, this.y + 4.5, { align: 'center' });
    this.y += 8;
  }

  /** Service pictures as a collage: three per row, image cropped to fill its tile, caption under it. */
  collage(items: { img: Img; caption: string }[]) {
    const gap = 4;
    const perRow = 3;
    const w = (CONTENT_W - gap * (perRow - 1)) / perRow;
    const h = 40;
    for (let i = 0; i < items.length; i += perRow) {
      this.ensure(h + 9);
      items.slice(i, i + perRow).forEach((p, j) => {
        const x = M + j * (w + gap);
        this.color(RULE, 'draw');
        this.color(TINT, 'fill');
        this.doc.roundedRect(x, this.y, w, h, 1.2, 1.2, 'FD');
        const scale = Math.min((w - 2) / p.img.w, (h - 2) / p.img.h);
        const iw = p.img.w * scale;
        const ih = p.img.h * scale;
        this.doc.addImage(p.img.data, 'JPEG', x + (w - iw) / 2, this.y + (h - ih) / 2, iw, ih, undefined, 'FAST');
        this.font(7, 'normal', MUTED);
        this.doc.text(p.caption, x, this.y + h + 3.5, { maxWidth: w });
      });
      this.y += h + 8;
    }
  }

  /** "Our valued clients": logos in evenly spaced tiles, up to 6 per row, name under each. */
  logoStrip(heading: string, items: { img: Img; name: string }[]) {
    if (!items.length) return;
    const perRow = Math.min(6, items.length);
    const gap = 4;
    const w = (CONTENT_W - gap * (perRow - 1)) / perRow;
    const tileH = 16;
    const rows = Math.ceil(items.length / perRow);
    this.ensure(10 + rows * (tileH + 7));
    this.font(7, 'bold', this.brand);
    this.doc.text(heading.toUpperCase(), M, this.y, { charSpace: 0.3 });
    this.y += 3;
    for (let r = 0; r < rows; r++) {
      items.slice(r * perRow, r * perRow + perRow).forEach((it, j) => {
        const x = M + j * (w + gap);
        this.color(RULE, 'draw');
        this.color([255, 255, 255], 'fill');
        this.doc.roundedRect(x, this.y, w, tileH, 1.2, 1.2, 'FD');
        const scale = Math.min((w - 4) / it.img.w, (tileH - 4) / it.img.h);
        const iw = it.img.w * scale;
        const ih = it.img.h * scale;
        this.doc.addImage(it.img.data, 'PNG', x + (w - iw) / 2, this.y + (tileH - ih) / 2, iw, ih, undefined, 'FAST');
        this.font(6.4, 'normal', MUTED);
        this.doc.text(it.name, x + w / 2, this.y + tileH + 3.2, { align: 'center', maxWidth: w });
      });
      this.y += tileH + 7;
    }
    this.y += 2;
  }

  /** Floor plan image with numbered pins (x / y are 0–1 of the image). */
  floorPlan(img: Img, pins: { x: number; y: number; label: string }[]) {
    const maxH = PAGE_H - FOOTER_H - 30;
    const scale = Math.min(CONTENT_W / img.w, maxH / img.h);
    const w = img.w * scale;
    const h = img.h * scale;
    this.ensure(h + 4);
    const x0 = M + (CONTENT_W - w) / 2;
    const y0 = this.y;
    this.doc.addImage(img.data, 'JPEG', x0, y0, w, h, undefined, 'FAST');
    this.color(RULE, 'draw');
    this.doc.rect(x0, y0, w, h, 'S');
    pins.forEach((p) => {
      const cx = x0 + p.x * w;
      const cy = y0 + p.y * h;
      this.color(this.brand, 'fill');
      this.doc.circle(cx, cy, 2.6, 'F');
      this.font(5.6, 'bold', [255, 255, 255]);
      this.doc.text(p.label, cx, cy + 0.9, { align: 'center' });
    });
    this.y += h + 6;
  }

  /** Starts a new page if `space` plus anything held back won't fit, then places what was held back. */
  ensure(space: number) {
    if (this.y > PAGE_TOP && this.y + this.pendingHeight + space > PAGE_LIMIT) {
      this.doc.addPage();
      this.y = PAGE_TOP;
    }
    const held = this.pending;
    this.pending = [];
    held.forEach((p) => p.draw());
  }

  /** The uploaded background image, faint and centred on the page; a status such as DRAFT prints across it. */
  private pageBackground() {
    if (!this.background) return;
    const { w: iw, h: ih, data } = this.background;
    const scale = Math.min(BACKGROUND_MAX_W / iw, BACKGROUND_MAX_H / ih);
    const percent = this.profile.watermarkOpacity ?? DEFAULT_BACKGROUND_OPACITY;
    this.doc.saveGraphicsState();
    // @ts-expect-error GState exists at runtime on jsPDF
    this.doc.setGState(new this.doc.GState({ opacity: percent / 100 }));
    this.doc.addImage(data, 'PNG', (PAGE_W - iw * scale) / 2, (PAGE_H - ih * scale) / 2, iw * scale, ih * scale, 'page-background', 'FAST');
    this.doc.restoreGraphicsState();
  }

  /** One quiet line on continuation pages: company on the left, document on the right. */
  private continuationHeader() {
    this.font(7.5, 'bold', this.navy);
    this.doc.text(this.profile.legalName, M, 11);
    this.font(7.5, 'normal', MUTED);
    this.doc.text(`${this.title}  ·  ${this.ref}`, PAGE_W - M, 11, { align: 'right' });
    this.color(RULE, 'draw');
    this.doc.setLineWidth(0.3);
    this.doc.line(M, 13, PAGE_W - M, 13);
  }

  /** Wraps text so its lines come out as even as possible, using no more lines than `maxW` needs. */
  private evenLines(text: string, maxW: number): string[] {
    const lines = this.doc.splitTextToSize(text, maxW) as string[];
    let best = lines;
    for (let w = maxW - 1; w > 10; w -= 1) {
      const tighter = this.doc.splitTextToSize(text, w) as string[];
      if (tighter.length > lines.length) break;
      best = tighter;
    }
    return best;
  }

  /**
   * Two parts under a thin rule as wide as the letterhead's: head quarter on the left, company and
   * service areas aligned to the right corner, with the verification QR between them.
   */
  private footer() {
    const p = this.profile;
    const fy = PAGE_H - FOOTER_H + 2.5;
    const LH = 3.5;
    const firstRow = fy + 4;
    const right = HEADER_RIGHT;
    this.color(RULE, 'draw');
    this.doc.setLineWidth(0.3);
    this.doc.line(PAGE_W - right, fy, right, fy);

    // Left part: head quarter, every line starting at the same edge
    const headQuarter = [p.address, p.city].filter(Boolean).join(', ');
    this.font(6.9, 'normal', MUTED);
    const addressLines = headQuarter ? this.evenLines(headQuarter, FOOTER_ADDRESS_W) : [];
    const addressW = Math.max(0, ...addressLines.map((l) => this.doc.getTextWidth(l)));
    if (addressLines.length) {
      this.font(6.8, 'bold', this.brand);
      this.doc.text('Head Quarter:', M, firstRow);
      this.font(6.9, 'normal', MUTED);
      addressLines.forEach((l, i) => this.doc.text(l, M, firstRow + (i + 1) * LH));
    }

    const QR_SIZE = 12.5;
    const QR_ROOM = this.qr ? QR_SIZE + 16 : 0; // the code, its "Scan to verify" label and a gap

    // Right part: company, then service areas on two lines at most
    this.font(7.5, 'bold', this.navy);
    const nameW = this.doc.getTextWidth(p.legalName);
    this.doc.text(p.legalName, right, firstRow, { align: 'right' });
    let rightW = nameW;
    const areas = serviceAreasOf(p);
    if (areas.length) {
      this.font(6.8, 'bold', this.brand);
      this.doc.text('Service Areas:', right, firstRow + LH, { align: 'right' });
      const perLine = Math.max(AREAS_PER_LINE, Math.ceil(areas.length / 2));
      const lines = [areas.slice(0, perLine), areas.slice(perLine)].filter((l) => l.length).map((l) => l.join(' | '));
      lines[lines.length - 1] += ' & nearby cities';
      // A long list prints smaller rather than running into the left part
      const room = right - (M + addressW + 5 + QR_ROOM);
      let size = 6.9;
      this.font(size, 'normal', INK);
      const widest = () => Math.max(...lines.map((l) => this.doc.getTextWidth(l)));
      while (size > 5 && widest() > room) {
        size -= 0.1;
        this.doc.setFontSize(size);
      }
      lines.forEach((l, i) => this.doc.text(l, right, firstRow + (i + 2) * LH, { align: 'right' }));
      rightW = Math.max(rightW, widest());
    }

    if (this.qr) {
      const qx = right - rightW - 5 - QR_SIZE;
      this.doc.addImage(this.qr.data, 'PNG', qx, fy + 2, QR_SIZE, QR_SIZE, 'verify-qr', 'FAST');
      this.font(6, 'bold', this.navy);
      this.doc.text('Scan to', qx - 1.5, fy + 7.5, { align: 'right' });
      this.doc.text('verify', qx - 1.5, fy + 10.3, { align: 'right' });
    }
  }

  /** Background image, status watermark, continuation header and footer on every page, then returns the document. */
  finish(): jsPDF {
    this.ensure(0);
    const pages = this.doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      this.doc.setPage(i);
      this.pageBackground();
      if (this.watermark) {
        this.doc.saveGraphicsState();
        // @ts-expect-error GState exists at runtime on jsPDF
        this.doc.setGState(new this.doc.GState({ opacity: 0.07 }));
        this.font(88, 'bold', this.navy);
        this.doc.text(this.watermark, PAGE_W / 2, PAGE_H / 2 + 20, { align: 'center', angle: 35 });
        this.doc.restoreGraphicsState();
      }
      if (i > 1) this.continuationHeader();
      this.footer();
    }
    return this.doc;
  }
}

// ---------------------------------------------------------------------------
// Verification: each document gets a QR linking to a public page that confirms
// it was issued by the company (doc_verifications/{id}, readable by id only)
// ---------------------------------------------------------------------------
const safe = (s: string) => s.replace(/[^\w.-]+/g, '_');

async function builder(title: string, ref: string, watermark?: string, override?: CompanyProfile) {
  const profile = override ?? companyProfile.get();
  const [logo, background] = await Promise.all([
    loadLogo(profile),
    profile.watermarkUrl ? loadImage(profile.watermarkUrl, 1000, 'image/png') : null,
  ]);
  const b = new DocBuilder({ profile, logo, title, ref, watermark, qr: null, background });
  b.letterhead();
  return { b, profile };
}

/** The client as typed on the proposal: Sales has no access to client records. */
const clientParty = (_type: string, _id: string, name: string, _branch?: string, heading = 'Client'): Party => ({
  heading,
  name,
  lines: [false, undefined],
});

const SVC_LABEL: Record<string, string> = {
  general_fumigation: 'General fumigation', cockroach_gel: 'Cockroach gel', rodent_control: 'Rodent control',
  termite_treatment: 'Termite treatment', bedbug_treatment: 'Bedbug treatment', mosquito_fogging: 'Mosquito / fly fogging',
  ant_treatment: 'Ant treatment', stored_grain_pest: 'Stored grain pest control', snake_reptile: 'Snake / reptile control',
  monitoring_visit: 'Monitoring visit',
};
const svcLabel = (s: string) => SVC_LABEL[s] || s.replace(/_/g, ' ');

/** Every branch / site the proposal covers, with services, visits and monthly charges. */
function branchSchedule(b: DocBuilder, proposal: Proposal) {
  const rows = proposal.branchBreakdowns ?? [];
  if (!rows.length) return;
  b.section(`Branches covered (${rows.length})`);
  b.table(
    ['#', 'Branch / site', 'Services / treatments', 'Visits\n/month', 'Monthly\ncharges (PKR)'],
    rows.map((br, i) => [
      i + 1,
      br.branchName + (br.address ? `\n${br.address}` : ''),
      (br.services || []).map((sv) => `${svcLabel(sv.service)}${sv.formula?.trim() ? ` — ${sv.formula.trim()}` : ''}${sv.frequency ? ` (${sv.frequency})` : ''}`).join('\n') || br.treatment || '—',
      String(br.visitsPerMonth ?? 1),
      money(br.monthlyAmount),
    ]),
    { columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { fontStyle: 'bold', cellWidth: 48 }, 2: { cellWidth: 66 }, 3: { halign: 'center', cellWidth: 16 }, 4: { halign: 'right' } } }
  );
  b.keyValues([['Total monthly charges (all branches)', pkr(rows.reduce((s, br) => s + (br.monthlyAmount || 0), 0))]], 2);
}

/** "Why choose us" box + "Our valued clients" logo strip, both from Settings → Company. */
async function proposalCredentials(b: DocBuilder, profile: CompanyProfile) {
  const points = (profile.proposalHighlights || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (points.length) b.noteBox(`Why choose ${profile.shortName || profile.legalName}`, points.map((p) => `•  ${p}`), b.brandTint);
  const logos = (await Promise.all(
    (profile.clientLogos ?? []).slice(0, 12).map(async (c) => {
      const img = await loadImage(c.url, 400, 'image/png');
      return img ? { img, name: c.name } : null;
    })
  )).filter(Boolean) as { img: Img; name: string }[];
  b.logoStrip('Our valued clients', logos);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
/** Monthly IPM service plan proposal: cover letter, scope A/B/C, terms (a)–(h), service plan, charges & tenure. */
async function buildPlanProposal(proposal: Proposal): Promise<jsPDF> {
  const watermark = ['draft', 'pending_approval'].includes(proposal.status) ? 'DRAFT' : proposal.status === 'rejected' ? 'REJECTED' : undefined;
  const ref = `${proposal.id}${proposal.revisionNumber ? `-R${proposal.revisionNumber}` : ''}`;
  const { b, profile } = await builder('Quotation', ref, watermark);
  const company = profile.shortName || profile.legalName;
  const pricing = planPricing({
    monthlyRate: proposal.monthlyRate ?? 0,
    taxMode: proposal.taxMode ?? 'exclusive',
    taxPercent: proposal.taxPercent,
    tenureMonths: proposal.tenureMonths ?? 12,
    discountPercent: proposal.discountPercent,
  });
  const validUntil = new Date(new Date(proposal.createdAt).getTime() + (proposal.validityDays || 30) * 86400000).toISOString();
  const fill = (t: string) =>
    fillTemplate(t, {
      clientName: proposal.customerName,
      companyName: company,
      siteName: proposal.branchName,
      monthlyRate: money(proposal.monthlyRate),
      tenureMonths: proposal.tenureMonths,
      tenureStart: proposal.tenureStart ? formatDate(proposal.tenureStart) : undefined,
      tenureEnd: proposal.tenureEnd ? formatDate(proposal.tenureEnd) : undefined,
      paymentTermsDays: proposal.paymentTermsDays ?? 15,
    });

  // The date is always the day the proposal was created
  b.registrationLine();
  b.titleBand(
    [
      { label: 'Ref. No.', value: ref },
      { label: 'Date', value: formatDate(proposal.createdAt) },
      { label: 'Valid until', value: formatDate(validUntil) },
    ],
    'Integrated Pest Management services'
  );

  // Cover letter
  const party = clientParty(proposal.customerType, proposal.customerId, proposal.customerName, proposal.branchId, 'To');
  const att = proposal.attentionTo;
  b.font(8.8, 'normal', INK);
  const toLines = [
    att?.name ? `Attn: ${att.name}${att.designation ? `, ${att.designation}` : ''}` : '',
    party.name,
    proposal.branchBreakdowns?.length
      ? `${proposal.branchBreakdowns.length} branch${proposal.branchBreakdowns.length === 1 ? '' : 'es'}: ${proposal.branchBreakdowns.map((br) => br.branchName).join(', ')}`
      : proposal.branchName ? `${proposal.branchName}` : '',
    proposal.clientAddress || (party.lines[1] as string) || '',
  ].filter(Boolean);
  b.ensure(toLines.length * 4.4 + 16);
  b.doc.text('To,', M, b.y);
  b.y += 4.6;
  toLines.forEach((l, i) => {
    b.font(8.8, i === 1 ? 'bold' : 'normal', INK);
    b.doc.text(l, M, b.y, { maxWidth: CONTENT_W });
    b.y += 4.4;
  });
  b.y += 2;
  b.font(9, 'bold', b.navy);
  b.doc.text('Subject: Proposal for Integrated Pest Management (IPM) Services', M, b.y);
  b.y += 6;
  b.paragraph(att?.name ? `Dear ${att.name},` : 'Dear Sir / Madam,');
  b.paragraph(fill(proposal.coverLetter || proposal.scopeOfWork));

  if (proposal.scopeSections?.length) {
    b.section('Scope of services');
    proposal.scopeSections.forEach((sec) => {
      b.subheading(`${sec.key}. ${fill(sec.title)}`);
      b.paragraph(fill(sec.body));
    });
  }

  if (proposal.terms?.length) {
    b.section('Terms');
    b.lettered(proposal.terms.map(fill));
  }

  b.section('Monthly IPM service plan');
  // The formula / brand column appears only when at least one row has one
  const planRows = proposal.servicePlan ?? [];
  const withFormula = planRows.some((row) => row.formula?.trim());
  b.table(
    withFormula ? ['#', 'Treatment / service', 'Formula / brand', 'Frequency'] : ['#', 'Service', 'Frequency'],
    planRows.map((row, i) => (withFormula ? [i + 1, row.service, row.formula?.trim() || '—', row.frequency] : [i + 1, row.service, row.frequency])),
    {
      columnStyles: withFormula
        ? { 0: { cellWidth: 9, halign: 'center' }, 1: { fontStyle: 'bold' }, 2: { cellWidth: 46 }, 3: { cellWidth: 42 } }
        : { 0: { cellWidth: 9, halign: 'center' }, 1: { fontStyle: 'bold' }, 2: { cellWidth: 52 } },
    }
  );
  b.keyValues([
    ['Total service visits per month', proposal.serviceVisitsPerMonth ? String(proposal.serviceVisitsPerMonth) : undefined],
    ['Follow-up visits per month', proposal.followUpVisitsPerMonth ? String(proposal.followUpVisitsPerMonth) : undefined],
    ['PCOs per visit', 'As per requirement'],
  ], 3);
  if (proposal.documentationIncluded?.length) b.noteBox('Documentation included', proposal.documentationIncluded.map((d) => `•  ${d}`));

  branchSchedule(b, proposal);

  b.section('Charges & tenure');
  b.keepRoomBelowNextTable(38);
  const taxLabel = proposal.taxPercent > 0 ? `Sales tax (${proposal.taxPercent}%)` : 'Sales tax';
  const months = proposal.tenureMonths ?? 12;
  b.table(
    ['Description', 'Amount (PKR)'],
    [
      [`Monthly charges${proposal.taxMode === 'inclusive' ? ' (excluding tax)' : ''}`, money(pricing.monthlyBase)],
      [`${taxLabel} per month`, money(pricing.monthlyTax)],
      ['Monthly charges including tax', money(pricing.monthlyTotal)],
      [`Tenure`, `${months} month${months === 1 ? '' : 's'}`],
    ],
    { columnStyles: { 0: { fontStyle: 'bold' }, 1: { halign: 'right', cellWidth: 70 } } }
  );
  const rows: [string, string][] = [[`Charges for ${months} month${months === 1 ? '' : 's'}`, pkr(pricing.subtotal)]];
  if (proposal.discountPercent > 0) rows.push([`Discount (${proposal.discountPercent}%)`, `- ${pkr(pricing.discountAmount)}`]);
  if (pricing.taxAmount > 0) rows.push([taxLabel, pkr(pricing.taxAmount)]);
  b.totals(rows, ['Total for tenure', pricing.totalAmount]);
  const snap = (proposal.templateSnapshot ?? {}) as { taxWording?: string; paymentTerms?: string };
  const current = documentTemplates.get();
  b.paragraph(fillTemplate(snap.taxWording ?? current.taxWording, { taxMode: proposal.taxMode === 'inclusive' ? 'inclusive' : 'exclusive' }), 8, MUTED);

  b.section('Payment terms');
  b.paragraph(`${fill(snap.paymentTerms ?? current.paymentTerms)}${proposal.paymentTerms ? ` ${proposal.paymentTerms}` : ''}`);

  // Exclusions and device ownership are included in the Terms list (no separate note box)

  await proposalCredentials(b, profile);

  b.paragraph(`We look forward to serving you. For any questions please contact ${proposal.preparedByName}${profile.phone ? ` at ${profile.phone}` : ''}.`);
  const stamp = profile.stampUrl ? await loadImage(profile.stampUrl, 400, 'image/png') : null;
  b.stampBlock(stamp, 'Accepted by client', att?.name || undefined, att?.designation);
  return b.finish();
}

async function buildProposal(proposal: Proposal): Promise<jsPDF> {
  if (proposal.servicePlan?.length) return buildPlanProposal(proposal);
  const watermark = ['draft', 'pending_approval'].includes(proposal.status) ? 'DRAFT' : proposal.status === 'rejected' ? 'REJECTED' : undefined;
  const ref = `${proposal.id}${proposal.revisionNumber ? `-R${proposal.revisionNumber}` : ''}`;
  const { b, profile } = await builder('Proposal & Quotation', ref, watermark);
  const validUntil = new Date(new Date(proposal.createdAt).getTime() + (proposal.validityDays || 30) * 86400000).toISOString();

  b.registrationLine();
  b.titleBand(
    [
      { label: 'Proposal No.', value: ref },
      { label: 'Date', value: formatDate(proposal.createdAt) },
      { label: 'Valid until', value: formatDate(validUntil) },
      { label: 'Prepared by', value: proposal.preparedByName },
    ],
    'Integrated Pest Management service proposal'
  );

  const branches = proposal.branchBreakdowns ?? [];
  b.parties(
    clientParty(proposal.customerType, proposal.customerId, proposal.customerName, proposal.branchId, 'Prepared for'),
    branches.length > 1
      ? {
        heading: 'Service sites',
        name: `${branches.length} branches`,
        lines: [...branches.slice(0, 5).map((br) => `•  ${br.branchName}`), branches.length > 5 ? `…and ${branches.length - 5} more (see table)` : false],
      }
      : {
        heading: 'Service site',
        name: branches[0]?.branchName || proposal.branchName || 'Main premises',
        lines: [branches[0]?.address || proposal.siteAddress, proposal.warrantyPeriodMonths ? `Warranty: ${proposal.warrantyPeriodMonths} months` : false, `Payment terms: ${proposal.paymentTerms}`],
      }
  );

  b.section('Scope of work');
  b.paragraph(proposal.scopeOfWork);

  branchSchedule(b, proposal);

  b.section('Services & pricing');
  b.keepRoomBelowNextTable(38);
  b.table(
    ['#', 'Service', 'Treatment method & materials', 'Frequency', 'Qty', 'Rate (PKR)', 'Amount (PKR)'],
    proposal.lineItems.map((li, i) => [
      i + 1,
      li.serviceName,
      [li.treatmentMethod, li.chemicalsSuggested].filter(Boolean).join('\n'),
      li.frequency || '',
      li.quantity,
      money(li.unitPrice),
      money(li.totalPrice),
    ]),
    {
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 40, fontStyle: 'bold' },
        2: { cellWidth: 56 },
        3: { cellWidth: 22 },
        4: { cellWidth: 11, halign: 'center' },
        5: { cellWidth: 22, halign: 'right' },
        6: { halign: 'right' },
      },
    }
  );

  const rows: [string, string][] = [['Subtotal', pkr(proposal.subtotal)]];
  if (proposal.discountPercent > 0) rows.push([`Discount (${proposal.discountPercent}%)`, `- ${pkr(proposal.discountAmount)}`]);
  if (proposal.taxPercent > 0) rows.push([`Sales tax (${proposal.taxPercent}%)`, pkr(proposal.taxAmount)]);
  b.totals(rows, ['Total payable', proposal.totalAmount]);

  b.section('Terms & conditions');
  // Move exclusions/device ownership into the terms list if present
  const extraTerms: string[] = [];
  if (proposal.exclusions) extraTerms.push(`Exclusions: ${proposal.exclusions}`);
  if (proposal.deviceOwnership) extraTerms.push(`Devices: ${proposal.deviceOwnership}`);
  b.numbered([
    `Payment terms: ${proposal.paymentTerms}.`,
    `This proposal is valid for ${proposal.validityDays || 30} days from the date above.`,
    proposal.warrantyPeriodMonths ? `Warranty: ${proposal.warrantyPeriodMonths} months. Free re-treatment if the targeted pests recur within the warranty period, subject to agreed hygiene recommendations.` : '',
    ...(profile.proposalTerms || '').split('\n'),
    ...extraTerms,
  ]);

  await proposalCredentials(b, profile);

  const stamp2 = profile.stampUrl ? await loadImage(profile.stampUrl, 400, 'image/png') : null;
  b.stampBlock(stamp2, 'Accepted by client');
  return b.finish();
}

export const proposalPdf = {
  async blob(proposal: Proposal): Promise<Blob> {
    return (await buildProposal(proposal)).output('blob');
  },
  fileName: (p: Proposal) => safe(`${companyProfile.get().shortName || 'IKPM'}_Proposal_${p.id}_${p.customerName}.pdf`),
  async download(proposal: Proposal) {
    (await buildProposal(proposal)).save(this.fileName(proposal));
  },
  async previewLetterhead(override?: CompanyProfile) {
    const { b, profile } = await builder('Sample Document', 'PREVIEW', 'SAMPLE', override);
    b.titleBand([
      { label: 'Document No.', value: 'PREVIEW' },
      { label: 'Date', value: formatDate(new Date().toISOString()) },
    ], 'This is how your company details appear on proposals, invoices and reports');
    b.parties(
      { heading: 'Client', name: 'Sample Client (Pvt) Ltd', lines: ['Plot 1, Industrial Area', 'Karachi, Sindh', 'Attn: Client Contact (Operations Manager)', '0300 0000000  ·  client@example.com'] },
      { heading: 'Service site', name: 'Main premises', lines: ['Site address appears here'] }
    );
    b.table(['#', 'Service', 'Qty', 'Amount (PKR)'], [[1, 'General pest control (monthly)', 1, money(25000)]], { columnStyles: { 0: { cellWidth: 8 }, 3: { halign: 'right' } } });
    b.totals([['Subtotal', pkr(25000)], ['Sales tax (15%)', pkr(3750)]], ['Total payable', 28750]);
    b.noteBox('Payment details', [profile.bankAccountTitle && `Account title: ${profile.bankAccountTitle}`, profile.bankName, profile.bankAccountNo && `Account no.: ${profile.bankAccountNo}`, profile.bankIban && `IBAN: ${profile.bankIban}`].filter(Boolean) as string[]);
    b.signatures([{ label: `For ${profile.shortName}`, name: profile.signatoryName || ' ', sub: profile.signatoryTitle }, { label: 'Client', name: ' ' }]);
    window.open(URL.createObjectURL(b.finish().output('blob')), '_blank');
  },
  clearImageCache() {
    imageCache.clear();
  },
};
