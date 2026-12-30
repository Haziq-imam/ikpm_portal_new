// Editable wording for proposals, contracts and the client SOP (Settings → Templates).
// Two kinds, each versioned in the document_templates table (a save always adds a new version,
// never overwrites): wording (cover letter, scope and SOP sections) and commercial (contract and
// payment terms, tax wording, device ownership). Only an admin can save.
// Defaults below are generic; {{placeholders}} are filled at generation.

import { supabase } from '../lib/supabase';
import { DEFAULT_COVER_LETTER, DEFAULT_DEVICE_OWNERSHIP, DEFAULT_SCOPE_SECTIONS, DEFAULT_TERMS, type ScopeSection } from '../lib/proposalPlan';
import { SOP_SECTIONS, type SopSection } from '../lib/sopTemplate';

export type TemplateKind = 'wording' | 'commercial';

export interface WordingTemplates {
  coverLetter: string;
  scopeSections: ScopeSection[];
  sopSections: SopSection[];
}

export interface CommercialTemplates {
  terms: string[];
  paymentTerms: string;
  taxWording: string;
  deviceOwnership: string;
}

export type DocumentTemplates = WordingTemplates & CommercialTemplates;

/** Which saved versions a generated document used ("W3 · C2"); 0 = built-in defaults. */
export interface TemplateVersionRef {
  wording: number;
  commercial: number;
}

export interface TemplateVersion<T = Partial<DocumentTemplates>> {
  id: string;
  kind: TemplateKind;
  version: number;
  data: T;
  savedBy: string;
  savedByUid: string;
  savedAt: string;
}

export const WORDING_KEYS = ['coverLetter', 'scopeSections', 'sopSections'] as const;
export const COMMERCIAL_KEYS = ['terms', 'paymentTerms', 'taxWording', 'deviceOwnership'] as const;

export const DEFAULT_PAYMENT_TERMS = 'Payment is due within {{paymentTermsDays}} days of submission of the monthly invoice.';
export const DEFAULT_TAX_WORDING = 'Prices are {{taxMode}} of provincial sales tax.';

export const defaultTemplates = (): DocumentTemplates => ({
  coverLetter: DEFAULT_COVER_LETTER,
  scopeSections: DEFAULT_SCOPE_SECTIONS.map((s) => ({ ...s })),
  sopSections: SOP_SECTIONS.map((s) => ({ ...s, paragraphs: [...s.paragraphs], bullets: s.bullets ? [...s.bullets] : undefined })),
  terms: [...DEFAULT_TERMS],
  paymentTerms: DEFAULT_PAYMENT_TERMS,
  taxWording: DEFAULT_TAX_WORDING,
  deviceOwnership: DEFAULT_DEVICE_OWNERSHIP,
});

const pick = <K extends keyof DocumentTemplates>(t: Partial<DocumentTemplates>, keys: readonly K[]) =>
  Object.fromEntries(keys.filter((k) => t[k] !== undefined).map((k) => [k, t[k]])) as Partial<Pick<DocumentTemplates, K>>;

/** Latest version per kind from a list of saved versions (pure; unit-tested). */
export function resolveTemplates(versions: TemplateVersion[], legacy?: Partial<DocumentTemplates>) {
  const latest = (kind: TemplateKind) => versions.filter((v) => v.kind === kind).sort((a, b) => b.version - a.version)[0];
  const w = latest('wording');
  const c = latest('commercial');
  const templates: DocumentTemplates = {
    ...defaultTemplates(),
    ...(legacy ? pick(legacy, [...WORDING_KEYS, ...COMMERCIAL_KEYS]) : {}),
    ...(w ? pick(w.data, WORDING_KEYS) : {}),
    ...(c ? pick(c.data, COMMERCIAL_KEYS) : {}),
  };
  return { templates, version: { wording: w?.version ?? 0, commercial: c?.version ?? 0 } as TemplateVersionRef, history: versions };
}

export const versionLabel = (v?: TemplateVersionRef) => (v ? `W${v.wording} · C${v.commercial}` : '—');

let versions: TemplateVersion[] = [];
let state = resolveTemplates([]);
let started = false;
const listeners = new Set<() => void>();

const refresh = () => {
  state = resolveTemplates(versions);
  listeners.forEach((l) => l());
};

async function load() {
  const { data, error } = await supabase
    .from('document_templates')
    .select('kind, version, data, saved_by, saved_at, profiles(full_name)')
    .order('saved_at', { ascending: false })
    .limit(60);
  if (error) return console.warn('Templates not loaded:', error.message);
  versions = data.map((r: any) => ({
    id: `${r.kind}_v${r.version}`,
    kind: r.kind,
    version: r.version,
    data: r.data,
    savedBy: r.profiles?.full_name || '',
    savedByUid: r.saved_by || '',
    savedAt: r.saved_at,
  }));
  refresh();
}

function start() {
  if (started) return;
  started = true;
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'SIGNED_OUT') setTimeout(() => void load(), 0);
  });
}

export const documentTemplates = {
  get(): DocumentTemplates {
    start();
    return state.templates;
  },
  version(): TemplateVersionRef {
    start();
    return { ...state.version };
  },
  history(): TemplateVersion[] {
    start();
    return state.history;
  },
  subscribe(listener: () => void) {
    start();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Saves a new version of one kind; the doc id makes a version number impossible to reuse. */
  async save(kind: TemplateKind, next: DocumentTemplates, by: { email: string; uid: string }): Promise<TemplateVersion> {
    const keys = kind === 'wording' ? WORDING_KEYS : COMMERCIAL_KEYS;
    const version = (kind === 'wording' ? state.version.wording : state.version.commercial) + 1;
    const entry: TemplateVersion = {
      id: `${kind}_v${version}`,
      kind,
      version,
      data: JSON.parse(JSON.stringify(pick(next, keys))),
      savedBy: by.email,
      savedByUid: by.uid,
      savedAt: new Date().toISOString(),
    };
    const { error } = await supabase.from('document_templates').insert({ kind, version, data: entry.data });
    if (error) throw new Error(error.code === '23505' ? 'Someone else saved a newer version. Reload and try again.' : error.message);
    await load();
    return entry;
  },
};
