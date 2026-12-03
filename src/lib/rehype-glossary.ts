/**
 * Rehype plugin: marks the first occurrence of each glossary term in a lesson with an inline card
 * (markup styled in global.css, behavior in src/components/GlossaryCards.astro).
 *
 * Runs inside the Markdown/MDX pipeline, so it cannot use astro:content: it reads
 * src/content/glossary/*.json with fs. The read is cached by a signature of the files
 * (name + mtime + size), so a changed JSON is picked up on the next lesson compile. In dev,
 * lessons that were already compiled are not re-rendered when only the glossary changes:
 * edit/save the lesson or restart `pnpm dev` to see glossary changes there.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  buildEntries,
  buildMatcher,
  findFirstMatches,
  sectionKeyFromLessonPath,
  type GlossaryEntry,
  type GlossaryFile,
  type GlossaryMatcher,
} from './glossary';

// Minimal hast shapes (the project does not depend on @types/hast).
interface Text {
  type: 'text';
  value: string;
}
interface Parent {
  type: string;
  tagName?: string;
  name?: string | null;
  properties?: Record<string, unknown>;
  children?: Node[];
}
type Node = Text | Parent;

interface VFileLike {
  path?: string;
  history?: string[];
}

export interface RehypeGlossaryOptions {
  /** absolute path of the folder with the glossary JSON files */
  dir?: string;
}

const SKIP_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'code', 'pre', 'kbd', 'samp', 'a', 'button',
  'table', 'math', 'svg', 'script', 'style', 'textarea',
]);
const SKIP_CLASSES = ['katex', 'katex-display', 'math', 'math-inline', 'math-display', 'gloss', 'not-glossary'];

function classList(node: Parent): string[] {
  const c = node.properties?.className;
  if (Array.isArray(c)) return c.map(String);
  return typeof c === 'string' ? c.split(/\s+/) : [];
}

function skip(node: Parent): boolean {
  if (node.type === 'element') {
    if (SKIP_TAGS.has(node.tagName ?? '')) return true;
    return classList(node).some((c) => SKIP_CLASSES.includes(c));
  }
  // MDX components (e.g. <Callout>): walk their children; skip lower-case JSX tags that we would skip as elements.
  if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') return SKIP_TAGS.has(node.name ?? '');
  // root and any other container (mdxjsEsm/expressions have no hast children)
  return node.type !== 'root';
}

let cache: { signature: string; entries: GlossaryEntry[]; matchers: Map<string, GlossaryMatcher | undefined> } | undefined;

function loadEntries(dir: string) {
  let names: string[];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith('.json')).sort();
  } catch {
    names = []; // folder missing: nothing to mark
  }
  const stats = names.map((n) => {
    try {
      const s = statSync(join(dir, n));
      return `${n}:${s.mtimeMs}:${s.size}`;
    } catch {
      return `${n}:?`;
    }
  });
  const signature = `${dir}|${stats.join('|')}`;
  if (cache?.signature === signature) return cache;

  const files: GlossaryFile[] = [];
  for (const n of names) {
    try {
      const data = JSON.parse(readFileSync(join(dir, n), 'utf8')) as { terms?: unknown };
      const terms = Array.isArray(data.terms)
        ? data.terms.filter(
            (t): t is GlossaryFile['terms'][number] =>
              !!t && typeof t.id === 'string' && typeof t.term === 'string' && typeof t.definition === 'string',
          )
        : [];
      files.push({ fileId: n.replace(/\.json$/, ''), terms });
    } catch (err) {
      // a file being written right now, or invalid JSON: the content collection reports the real error
      console.warn(`[rehype-glossary] skipping ${n}: ${(err as Error).message}`);
    }
  }
  cache = { signature, entries: buildEntries(files), matchers: new Map() };
  return cache;
}

function matcherFor(dir: string, sectionKey: string) {
  const c = loadEntries(dir);
  if (!c.matchers.has(sectionKey)) c.matchers.set(sectionKey, buildMatcher(c.entries, sectionKey));
  return c.matchers.get(sectionKey);
}

const text = (value: string): Text => ({ type: 'text', value });
const el = (tagName: string, properties: Record<string, unknown>, children: Node[]): Parent => ({
  type: 'element',
  tagName,
  properties,
  children,
});

/** `<span class="gloss"><button …>word</button><span role="tooltip" …>card</span></span>` (phrasing content only). */
export function glossNode(entry: GlossaryEntry, matched: string, cardId: string): Parent {
  const card: Node[] = [
    el('strong', { className: ['gloss-card-term'] }, [text(entry.term)]),
    el('span', { className: ['gloss-card-def'] }, [text(entry.definition)]),
  ];
  if (entry.note) card.push(el('em', { className: ['gloss-card-note'] }, [text(entry.note)]));
  card.push(el('a', { className: ['gloss-card-link'], href: `/glosario#${entry.anchor}` }, [text('Ver en el glosario →')]));
  return el('span', { className: ['gloss'] }, [
    el('button', { type: 'button', className: ['gloss-term'], ariaDescribedBy: [cardId] }, [text(matched)]),
    el('span', { role: 'tooltip', id: cardId, className: ['gloss-card'] }, card),
  ]);
}

export default function rehypeGlossary(options: RehypeGlossaryOptions = {}) {
  const dir = options.dir ?? resolve(process.cwd(), 'src/content/glossary');
  return (tree: Node, file: VFileLike) => {
    const path = file.path ?? file.history?.[0] ?? '';
    const sectionKey = sectionKeyFromLessonPath(path);
    if (!sectionKey) return; // only lessons get glossary cards
    const matcher = matcherFor(dir, sectionKey);
    if (!matcher) return;
    const used = new Set<string>();
    let n = 0;

    const walk = (node: Parent) => {
      const children = node.children;
      if (!children) return;
      for (let i = 0; i < children.length; i++) {
        const child = children[i]!;
        if (child.type === 'text') {
          const value = (child as Text).value;
          const matches = findFirstMatches(value, matcher, used);
          if (matches.length === 0) continue;
          const parts: Node[] = [];
          let last = 0;
          for (const m of matches) {
            if (m.start > last) parts.push(text(value.slice(last, m.start)));
            parts.push(glossNode(m.entry, value.slice(m.start, m.end), `g-${m.entry.anchor}-${++n}`));
            last = m.end;
          }
          if (last < value.length) parts.push(text(value.slice(last)));
          children.splice(i, 1, ...parts);
          i += parts.length - 1;
        } else if (!skip(child as Parent)) {
          walk(child as Parent);
        }
      }
    };
    walk(tree as Parent);
  };
}
