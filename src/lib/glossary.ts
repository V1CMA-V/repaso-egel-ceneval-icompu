/**
 * Glossary: pure logic shared by the rehype plugin (src/lib/rehype-glossary.ts) and /glosario.
 * No fs / astro:content here so it can be unit-tested and imported from astro.config.
 */

export interface GlossaryTerm {
  id: string;
  term: string;
  aliases?: string[];
  definition: string;
  note?: string;
  /** "section": only marked in lessons of its own section (for words that are common elsewhere in the area) */
  scope?: 'section';
}

export interface GlossaryFile {
  /** file name without extension, e.g. "software-datos" */
  fileId: string;
  terms: GlossaryTerm[];
}

export interface GlossaryEntry extends GlossaryTerm {
  fileId: string;
  /** "software/datos" when the file name follows <area>-<section>; otherwise the raw fileId */
  sectionKey: string;
  /** unique across the whole glossary: the id, or "<fileId>-<id>" when the id is repeated */
  anchor: string;
}

/** "software-datos" → "software/datos" (only the first dash separates area and section). */
export function sectionKeyFromFileId(fileId: string): string {
  const i = fileId.indexOf('-');
  return i > 0 ? `${fileId.slice(0, i)}/${fileId.slice(i + 1)}` : fileId;
}

/** Section of a lesson from its path: …/lessons/<area>/<section>/… → "area/section". */
export function sectionKeyFromLessonPath(path: string): string | undefined {
  const m = /[\\/]lessons[\\/]([^\\/]+)[\\/]([^\\/]+)[\\/]/.exec(path);
  return m ? `${m[1]}/${m[2]}` : undefined;
}

/** Flattens the files into entries with unique anchors, in a deterministic order (fileId, then id). */
export function buildEntries(files: GlossaryFile[]): GlossaryEntry[] {
  const sorted = [...files].sort((a, b) => a.fileId.localeCompare(b.fileId));
  const idCount = new Map<string, number>();
  for (const f of sorted) for (const t of f.terms) idCount.set(t.id, (idCount.get(t.id) ?? 0) + 1);
  const seen = new Set<string>();
  const out: GlossaryEntry[] = [];
  for (const f of sorted) {
    for (const t of f.terms) {
      let anchor = (idCount.get(t.id) ?? 0) > 1 ? `${f.fileId}-${t.id}` : t.id;
      // ids repeated inside the same file (invalid data) still get distinct anchors
      for (let n = 2; seen.has(anchor); n++) anchor = `${f.fileId}-${t.id}-${n}`;
      seen.add(anchor);
      out.push({ ...t, fileId: f.fileId, sectionKey: sectionKeyFromFileId(f.fileId), anchor });
    }
  }
  return out;
}

const lower = (s: string) => s.normalize('NFC').toLocaleLowerCase('es').replace(/\s+/g, ' ').trim();

const DEACCENT: Record<string, string> = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' };

/** Regular Spanish plural of one word (vowel → +s, -ón → -ones, -z → -ces, consonant → +es). */
function pluralWord(w: string): string {
  const accented = /([áéíóú])([ns])$/.exec(w);
  if (accented) return `${w.slice(0, -2)}${DEACCENT[accented[1]!]}${accented[2]}es`;
  if (/[aeiouáéó]$/.test(w)) return `${w}s`;
  if (w.endsWith('z')) return `${w.slice(0, -1)}ces`;
  if (/[\p{L}]$/u.test(w)) return `${w}es`;
  return w;
}

/**
 * Surface form + simple plurals: +s, +es, the regular plural of the last word (interrupción → interrupciones)
 * and, for multi-word terms, every word or only the first one pluralized
 * (árbol binario → árboles binarios; árbol de expansión → árboles de expansión).
 */
export function inflections(form: string): string[] {
  const f = lower(form);
  if (!f) return [];
  const words = f.split(' ');
  const out = new Set([f, `${f}s`, `${f}es`]);
  out.add([...words.slice(0, -1), pluralWord(words.at(-1)!)].join(' '));
  if (words.length > 1) {
    out.add(words.map(pluralWord).join(' '));
    out.add([pluralWord(words[0]!), ...words.slice(1)].join(' '));
  }
  return [...out];
}

export interface GlossaryMatcher {
  regex: RegExp;
  /** lower-cased matched text → entry */
  lookup: Map<string, GlossaryEntry>;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const areaOf = (sectionKey: string) => sectionKey.split('/')[0];

/**
 * Builds one regex for a lesson of `sectionKey` ("area/section"). Only terms of the same AREA apply
 * (glossary/<area>-*.json ↔ lessons/<area>/**): a technical term of one area is often a common word in
 * another («carga», «contexto»), so other areas never apply. Inside the area, when a form exists in
 * several sections, the lesson's own section wins, then the first one in buildEntries order (deterministic).
 * Terms with `scope: "section"` (e.g. «marco», «malla») only apply to their own section.
 * Alternatives are sorted longest first so "árbol binario" beats "árbol".
 */
export function buildMatcher(entries: GlossaryEntry[], sectionKey: string): GlossaryMatcher | undefined {
  const area = areaOf(sectionKey);
  const ranked = entries
    .filter((e) => (e.scope === 'section' ? e.sectionKey === sectionKey : areaOf(e.sectionKey) === area))
    // stable sort keeps buildEntries order inside each group
    .sort((a, b) => Number(b.sectionKey === sectionKey) - Number(a.sectionKey === sectionKey));
  const lookup = new Map<string, GlossaryEntry>();
  for (const e of ranked) {
    for (const form of [e.term, ...(e.aliases ?? [])]) {
      for (const v of inflections(form)) if (!lookup.has(v)) lookup.set(v, e);
    }
  }
  if (lookup.size === 0) return undefined;
  const alts = [...lookup.keys()]
    .sort((a, b) => b.length - a.length || a.localeCompare(b))
    .map((k) => k.split(' ').map(escapeRe).join('\\s+'));
  // Unicode word boundaries: letters (incl. accents, ñ), marks, digits and "_" are word characters.
  const regex = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_])(?:${alts.join('|')})(?![\\p{L}\\p{M}\\p{N}_])`, 'giu');
  return { regex, lookup };
}

export interface GlossaryMatch {
  start: number;
  end: number;
  entry: GlossaryEntry;
}

/** Entry identity used to mark a term only once (its term and all its aliases count as the same). */
export const entryKey = (e: GlossaryEntry) => e.anchor;

/**
 * First occurrences in `text` of entries not yet in `used` (mutated: matched entries are added),
 * so calling it on consecutive text nodes of a document marks each term only once.
 */
export function findFirstMatches(text: string, matcher: GlossaryMatcher, used: Set<string>): GlossaryMatch[] {
  const out: GlossaryMatch[] = [];
  matcher.regex.lastIndex = 0;
  for (const m of text.matchAll(matcher.regex)) {
    const entry = matcher.lookup.get(lower(m[0]));
    if (!entry || used.has(entryKey(entry))) continue;
    used.add(entryKey(entry));
    out.push({ start: m.index, end: m.index + m[0].length, entry });
  }
  return out;
}
