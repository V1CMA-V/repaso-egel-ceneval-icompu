import { isDue, type ErrorCause, type ErrorQuestion, type ErrorRecord, type LessonTips } from './errors';
/** A lesson with misses in the Tabla de errores. */
export interface WeakTopic {
  lesson: string;
  title: string;
  section: string;
  sectionTitle: string;
  /** distinct questions with pending misses */
  questions: number;
  /** total pending misses */
  misses: number;
  /** questions due for review now */
  due: number;
  causes: Partial<Record<ErrorCause, number>>;
}

export interface WeakSection {
  section: string;
  sectionTitle: string;
  misses: number;
  questions: number;
}

/** Groups the Tabla de errores by lesson, weakest first (most misses, then most questions). */
export function weakTopics(
  questions: ErrorQuestion[],
  errors: Record<string, ErrorRecord>,
  tips: Record<string, LessonTips>,
  now: number,
): WeakTopic[] {
  const byLesson = new Map<string, WeakTopic>();
  for (const q of questions) {
    const rec = errors[q.id];
    if (!rec || !q.lesson) continue;
    let t = byLesson.get(q.lesson);
    if (!t) {
      const tip = tips[q.lesson];
      const section = tip?.section ?? q.section;
      t = {
        lesson: q.lesson,
        title: tip?.title ?? q.lesson,
        section,
        sectionTitle: tip?.sectionTitle ?? section,
        questions: 0,
        misses: 0,
        due: 0,
        causes: {},
      };
      byLesson.set(q.lesson, t);
    }
    t.questions++;
    t.misses += rec.count;
    if (isDue(rec, now)) t.due++;
    if (rec.cause) t.causes[rec.cause] = (t.causes[rec.cause] ?? 0) + 1;
  }
  return [...byLesson.values()].sort((a, b) => b.misses - a.misses || b.questions - a.questions);
}

/** Sums weak topics per section, most misses first. */
export function weakSections(topics: WeakTopic[]): WeakSection[] {
  const bySection = new Map<string, WeakSection>();
  for (const t of topics) {
    const s = bySection.get(t.section) ?? { section: t.section, sectionTitle: t.sectionTitle, misses: 0, questions: 0 };
    s.misses += t.misses;
    s.questions += t.questions;
    bySection.set(t.section, s);
  }
  return [...bySection.values()].sort((a, b) => b.misses - a.misses || b.questions - a.questions);
}

/** Filter for the Tabla de errores question list. */
export type ErrorFilter = { kind: 'all' } | { kind: 'section'; section: string } | { kind: 'lesson'; lesson: string };

export const ALL_ERRORS: ErrorFilter = { kind: 'all' };

/** From this many questions missed in one lesson, suggest reviewing the whole lesson before retrying them. */
export const REVIEW_LESSON_AT = 3;

/** Section of a question, preferring its lesson's section (same rule as weakTopics). */
const sectionOf = (q: ErrorQuestion, tips: Record<string, LessonTips>) => (q.lesson ? tips[q.lesson]?.section : undefined) ?? q.section;

export function matchesFilter(q: ErrorQuestion, filter: ErrorFilter, tips: Record<string, LessonTips>): boolean {
  if (filter.kind === 'lesson') return q.lesson === filter.lesson;
  if (filter.kind === 'section') return sectionOf(q, tips) === filter.section;
  return true;
}

/** Serializes a filter for a <select> value ("all", "section:redes/seguridad", "lesson:redes/seguridad/01-…"). */
export const filterKey = (f: ErrorFilter) => (f.kind === 'all' ? 'all' : f.kind === 'section' ? `section:${f.section}` : `lesson:${f.lesson}`);

export function parseFilterKey(key: string): ErrorFilter {
  if (key.startsWith('section:')) return { kind: 'section', section: key.slice(8) };
  if (key.startsWith('lesson:')) return { kind: 'lesson', lesson: key.slice(7) };
  return ALL_ERRORS;
}

/** Most frequent self-tagged cause, if any. */
export function dominantCause(causes: Partial<Record<ErrorCause, number>>): ErrorCause | undefined {
  let best: ErrorCause | undefined;
  for (const [c, n] of Object.entries(causes) as [ErrorCause, number][]) {
    if (n > 0 && (!best || n > (causes[best] ?? 0))) best = c;
  }
  return best;
}
