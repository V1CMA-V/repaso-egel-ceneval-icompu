import { persistentAtom } from '@nanostores/persistent';
import { newCard, review, type CardState, type Grade } from './sm2';
import type { AreaScore, SimMode, SimReview, SimState } from './simulacro';
import { addEntry, dayKey, type StudyEntry, type StudyLog } from './pomodoro';
import { applyErrors, tagSimErrors, type ErrorCause, type ErrorRecord } from './errors';
import { appendResults, type ResultEntry, type ResultSource } from './readiness';
import type { FinalPlanState } from './finalplan';

export interface ExamRecord {
  best: number;
  total: number;
  passed: boolean;
  attempts: number[]; // timestamps
}

export type { ErrorRecord } from './errors';

export interface SimRecord {
  id: string;
  at: number;
  mode: SimMode;
  areas: Record<string, AreaScore>;
  /** segundos promedio por reactivo vs. objetivo (simulacros antiguos no lo tienen) */
  pace?: { avg: number; target: number };
  /** preguntas, respuestas y tiempos para volver a ver la revisión (simulacros antiguos no lo tienen) */
  review?: SimReview;
}

export interface Progress {
  lessons: string[];
  /** cuándo se completó cada lección (id → timestamp); las marcadas antes de existir esto no tienen fecha */
  lessonDone: Record<string, number>;
  /** meta de lecciones por día, por fecha en que se fijó (YYYY-MM-DD → lecciones) */
  lessonGoals: Record<string, number>;
  exams: Record<string, ExamRecord>;
  errors: Record<string, ErrorRecord>;
  cards: Record<string, CardState>;
  /** práctica mixta acumulada por área */
  practice: Record<string, AreaScore>;
  sims: SimRecord[];
  /** tiempo de estudio (pomodoro) por día y área */
  study: StudyLog;
  /** último bloque registrado (evita duplicados entre pestañas) */
  studyBlock: number;
  /** resultados por subárea (exámenes, práctica, simulacros) para el termómetro de preparación */
  results: ResultEntry[];
  /** plan de los últimos días, congelado al generarlo */
  finalPlan: FinalPlanState | null;
  /** tareas del plan marcadas a mano */
  planDone: Record<string, boolean>;
}

const empty = (): Progress => ({
  lessons: [],
  lessonDone: {},
  lessonGoals: {},
  exams: {},
  errors: {},
  cards: {},
  practice: {},
  sims: [],
  study: {},
  studyBlock: 0,
  results: [],
  finalPlan: null,
  planDone: {},
});

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Keeps only the known Progress fields whose type matches; anything else falls back to the empty value. */
function normalize(raw: unknown): Progress {
  const base = empty();
  if (!isObj(raw)) return base;
  const next: Record<string, unknown> = { ...base };
  for (const [k, def] of Object.entries(base)) {
    const v = raw[k];
    if (k === 'finalPlan') next[k] = isObj(v) ? v : null;
    else if (Array.isArray(def)) next[k] = Array.isArray(v) ? v : def;
    else if (typeof def === 'number') next[k] = typeof v === 'number' ? v : def;
    else next[k] = isObj(v) ? v : def;
  }
  return next as unknown as Progress;
}

/** Parses an exported progress file; throws if it is not one (e.g. any other JSON). */
export function parseProgress(json: string): Progress {
  const raw: unknown = JSON.parse(json);
  if (!isObj(raw) || !Array.isArray(raw.lessons) || !isObj(raw.exams)) {
    throw new Error('El archivo no es un progreso exportado de este sitio.');
  }
  return normalize(raw);
}

export const progress = persistentAtom<Progress>('ceneval:progress', empty(), {
  encode: JSON.stringify,
  decode: (raw) => {
    try {
      return normalize(JSON.parse(raw));
    } catch {
      return empty();
    }
  },
});

/** Simulacro en curso (se conserva al recargar la página). */
export const simActive = persistentAtom<SimState | null>('ceneval:sim', null, {
  encode: JSON.stringify,
  decode: (raw) => {
    try {
      return JSON.parse(raw) as SimState | null;
    } catch {
      return null;
    }
  },
});

export const theme = persistentAtom<'dark' | 'light'>('ceneval:theme', 'dark');

/** Sidebar areas the user expanded (slugs). The current area is open by default regardless. */
export const openAreas = persistentAtom<string[]>('ceneval:open-areas', [], {
  encode: JSON.stringify,
  decode: (raw) => {
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [];
    } catch {
      return [];
    }
  },
});

export function toggleLesson(id: string) {
  const p = progress.get();
  const done = p.lessons.includes(id);
  const lessonDone = { ...p.lessonDone };
  if (done) delete lessonDone[id];
  else lessonDone[id] = Date.now();
  progress.set({ ...p, lessons: done ? p.lessons.filter((l) => l !== id) : [...p.lessons, id], lessonDone });
}

/** Sets the daily lesson goal from today on; past days keep the goal they had. */
export function setLessonGoal(goal: number) {
  const p = progress.get();
  const n = Math.min(20, Math.max(1, Math.round(goal) || 1));
  progress.set({ ...p, lessonGoals: { ...p.lessonGoals, [dayKey(Date.now())]: n } });
}

/** `picks`: option chosen per question id (for "Elegiste…" in the Tabla de errores). */
export type Picks = Record<string, number | undefined>;

export function recordExam(
  sectionKey: string,
  correct: number,
  total: number,
  passed: boolean,
  wrongIds: string[],
  rightIds: string[],
  picks: Picks = {},
) {
  const p = progress.get();
  const prev = p.exams[sectionKey];
  const now = Date.now();
  progress.set({
    ...p,
    results: appendResults(p.results, [{ at: now, section: sectionKey, correct, total, source: 'exam' }]),
    errors: applyErrors(p.errors, wrongIds, rightIds, now, picks),
    exams: {
      ...p.exams,
      [sectionKey]: {
        best: Math.max(prev?.best ?? 0, correct),
        total,
        passed: (prev?.passed ?? false) || passed,
        attempts: [...(prev?.attempts ?? []), now],
      },
    },
  });
}

const sectionResults = (bySection: Record<string, AreaScore>, at: number, source: ResultSource): ResultEntry[] =>
  Object.entries(bySection).map(([section, s]) => ({ at, section, correct: s.correct, total: s.total, source }));

/**
 * `bySection`: score per subárea for the termómetro; omit it for rounds that should not count (e.g. only errors).
 * `hintedIds`: questions answered with the hint open (a correct one is not mastery, see applyErrors).
 */
export function recordPractice(
  areas: Record<string, AreaScore>,
  wrongIds: string[],
  rightIds: string[],
  picks: Picks = {},
  bySection: Record<string, AreaScore> = {},
  hintedIds: string[] = [],
) {
  const p = progress.get();
  const now = Date.now();
  const practice = { ...p.practice };
  for (const [area, s] of Object.entries(areas)) {
    const prev = practice[area] ?? { correct: 0, total: 0 };
    practice[area] = { correct: prev.correct + s.correct, total: prev.total + s.total };
  }
  progress.set({
    ...p,
    practice,
    results: appendResults(p.results, sectionResults(bySection, now, 'practice')),
    errors: applyErrors(p.errors, wrongIds, rightIds, now, picks, hintedIds),
  });
}

export function recordSim(
  rec: SimRecord,
  wrongIds: string[],
  rightIds: string[],
  picks: Picks = {},
  bySection: Record<string, AreaScore> = {},
) {
  const p = progress.get();
  if (p.sims.some((s) => s.id === rec.id)) return; // idempotent
  const now = Date.now();
  progress.set({
    ...p,
    sims: [...p.sims, rec],
    results: appendResults(p.results, sectionResults(bySection, now, 'sim')),
    errors: tagSimErrors(applyErrors(p.errors, wrongIds, rightIds, now, picks), wrongIds, rec.id),
  });
}

export function setFinalPlan(plan: FinalPlanState | null) {
  progress.set({ ...progress.get(), finalPlan: plan });
}

export function togglePlanTask(id: string) {
  const p = progress.get();
  const planDone = { ...p.planDone };
  if (planDone[id]) delete planDone[id];
  else planDone[id] = true;
  progress.set({ ...p, planDone });
}

/** Retry of a question from the Tabla de errores itself. A correct answer with the hint does not count towards clearing it. */
export function retryError(id: string, chosen: number, correct: boolean, hinted = false) {
  const p = progress.get();
  const errors = correct
    ? applyErrors(p.errors, [], [id], Date.now(), {}, hinted ? [id] : [])
    : applyErrors(p.errors, [id], [], Date.now(), { [id]: chosen });
  progress.set({ ...p, errors });
}

/** Takes a question out of the Tabla de errores by hand (the user says it is mastered). */
export function clearError(id: string) {
  const p = progress.get();
  if (!p.errors[id]) return;
  const errors = { ...p.errors };
  delete errors[id];
  progress.set({ ...p, errors });
}

/** Self-tagged reason for a miss; null clears it. */
export function setErrorCause(id: string, cause: ErrorCause | null) {
  const p = progress.get();
  const e = p.errors[id];
  if (!e) return;
  const next = { ...e };
  if (cause) next.cause = cause;
  else delete next.cause;
  progress.set({ ...p, errors: { ...p.errors, [id]: next } });
}

export function gradeCard(id: string, grade: Grade) {
  const p = progress.get();
  progress.set({ ...p, cards: { ...p.cards, [id]: review(p.cards[id] ?? newCard(), grade) } });
}

export function exportProgress() {
  return JSON.stringify(progress.get(), null, 2);
}

export function importProgress(json: string): Progress {
  const next = parseProgress(json);
  progress.set(next);
  return next;
}

/** Adds a pomodoro focus block to the study log (ignored if that block was already recorded). */
export function recordStudy(entry: StudyEntry) {
  const p = progress.get();
  const next = addEntry(p.study, p.studyBlock, entry);
  if (next) progress.set({ ...p, study: next.log, studyBlock: next.lastBlock });
}
