import { AREAS, type AreaMeta } from './curriculum';
import { estimateIndex } from './scoring';

export type ResultSource = 'exam' | 'practice' | 'sim';

/** One graded batch of questions of a single subárea (section exam, mixed practice or simulacro). */
export interface ResultEntry {
  at: number;
  section: string;
  correct: number;
  total: number;
  source: ResultSource;
}

/** Results kept in progress (oldest dropped first). */
export const MAX_RESULTS = 600;
/** Accuracy uses roughly the most recent N questions of each subárea, so it follows your current level. */
export const RECENT_QUESTIONS = 30;
/** Accuracy considered "dominado": points to gain are measured up to this level. */
export const TARGET = 0.85;
/** Assumed accuracy of a subárea without data, only to rank it in the plan. */
const UNKNOWN_ACC = 0.5;

export type Confidence = 'none' | 'low' | 'medium' | 'high';

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  none: 'sin datos',
  low: 'pocos datos',
  medium: 'confianza media',
  high: 'confianza alta',
};

export interface SectionReadiness {
  key: string;
  code: string;
  title: string;
  area: string;
  reactivos: number;
  /** accuracy 0–1, null without data */
  acc: number | null;
  /** questions behind `acc` */
  n: number;
  confidence: Confidence;
  /** acc comes only from the best section-exam score (no recent results) */
  fromExam: boolean;
  /** reactivos you would gain by reaching TARGET (unknown accuracy assumed at 50 %) */
  pointsToGain: number;
}

export interface ExamBest {
  best: number;
  total: number;
}

export function appendResults(prev: ResultEntry[], add: ResultEntry[]): ResultEntry[] {
  const next = [...prev, ...add.filter((r) => r.total > 0)];
  return next.length > MAX_RESULTS ? next.slice(next.length - MAX_RESULTS) : next;
}

/** Accuracy over the most recent ~RECENT_QUESTIONS questions of a section (whole batches, newest first). */
export function sectionAccuracy(
  results: ResultEntry[],
  section: string,
  exam?: ExamBest,
): { acc: number | null; n: number; confidence: Confidence; fromExam: boolean } {
  let correct = 0;
  let n = 0;
  for (let i = results.length - 1; i >= 0 && n < RECENT_QUESTIONS; i--) {
    const r = results[i]!;
    if (r.section !== section) continue;
    correct += r.correct;
    n += r.total;
  }
  if (n === 0) {
    if (exam && exam.total > 0) return { acc: exam.best / exam.total, n: exam.total, confidence: 'low', fromExam: true };
    return { acc: null, n: 0, confidence: 'none', fromExam: false };
  }
  const confidence: Confidence = n < 10 ? 'low' : n < 25 ? 'medium' : 'high';
  return { acc: correct / n, n, confidence, fromExam: false };
}

/** Readiness of every subárea that has reactivos in the exam. */
export function readiness(
  results: ResultEntry[],
  exams: Record<string, ExamBest | undefined>,
  areas: AreaMeta[] = AREAS,
): SectionReadiness[] {
  return areas.flatMap((a) =>
    a.sections
      .filter((s) => (s.reactivos ?? 0) > 0)
      .map((s) => {
        const r = sectionAccuracy(results, s.key, exams[s.key]);
        const reactivos = s.reactivos!;
        const acc = r.acc ?? UNKNOWN_ACC;
        return {
          key: s.key,
          code: s.code,
          title: s.title,
          area: a.slug,
          reactivos,
          ...r,
          pointsToGain: Math.max(0, reactivos * (TARGET - acc)),
        };
      }),
  );
}

export type Level = 'Aún no satisfactorio' | 'Satisfactorio' | 'Sobresaliente';

export const levelFor = (index: number): Level =>
  index >= 1150 ? 'Sobresaliente' : index >= 1000 ? 'Satisfactorio' : 'Aún no satisfactorio';

export interface PartEstimate {
  /** weighted accuracy over the subáreas with data, null if none */
  ratio: number | null;
  index: number | null;
  level: Level | null;
  /** share of the part's reactivos backed by data */
  coverage: number;
  /** too little coverage to trust the index */
  preliminary: boolean;
}

/** Weighted (by reactivos) estimate of one exam part: Disciplinar or Lenguaje. */
export function estimatePart(rows: SectionReadiness[]): PartEstimate {
  const total = rows.reduce((n, r) => n + r.reactivos, 0);
  const known = rows.filter((r) => r.acc !== null);
  const covered = known.reduce((n, r) => n + r.reactivos, 0);
  const coverage = total ? covered / total : 0;
  if (covered === 0) return { ratio: null, index: null, level: null, coverage, preliminary: true };
  const ratio = known.reduce((n, r) => n + r.acc! * r.reactivos, 0) / covered;
  const index = estimateIndex(ratio);
  return { ratio, index, level: levelFor(index), coverage, preliminary: coverage < 0.7 };
}

export function examEstimate(rows: SectionReadiness[]) {
  const disciplinar = estimatePart(rows.filter((r) => r.area !== 'lenguaje'));
  const lenguaje = estimatePart(rows.filter((r) => r.area === 'lenguaje'));
  // The global result requires at least Satisfactorio in Disciplinar (see the FAQ on the home page).
  const passing = disciplinar.index === null ? null : disciplinar.index >= 1000;
  return { disciplinar, lenguaje, passing };
}

/** Where to study first: subáreas without data, then the most points to gain. */
export function priorities(rows: SectionReadiness[]): SectionReadiness[] {
  return [...rows].sort((a, b) => {
    const na = a.acc === null ? 1 : 0;
    const nb = b.acc === null ? 1 : 0;
    if (na !== nb) return nb - na;
    return b.pointsToGain - a.pointsToGain || b.reactivos - a.reactivos;
  });
}
