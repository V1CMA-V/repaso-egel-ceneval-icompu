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

/** Most frequent self-tagged cause, if any. */
export function dominantCause(causes: Partial<Record<ErrorCause, number>>): ErrorCause | undefined {
  let best: ErrorCause | undefined;
  for (const [c, n] of Object.entries(causes) as [ErrorCause, number][]) {
    if (n > 0 && (!best || n > (causes[best] ?? 0))) best = c;
  }
  return best;
}
