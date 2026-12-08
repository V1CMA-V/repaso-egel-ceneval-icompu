import { dayKey } from './pomodoro';
import type { Question } from './scoring';

/** Why the user thinks they missed a question (self-tagged in the Tabla de errores). */
export type ErrorCause = 'no-sabia' | 'confundi' | 'lei-mal';

export const ERROR_CAUSES: Record<ErrorCause, string> = {
  'no-sabia': 'No lo sabía',
  confundi: 'Lo confundí',
  'lei-mal': 'Leí mal',
};

export interface ErrorRecord {
  /** misses still to clear */
  count: number;
  /** last time it was missed */
  last: number;
  /** next time it should be reviewed (spaced repetition); missing = due now */
  due?: number;
  /** correct answers on distinct days since the last miss */
  hits?: number;
  /** day (YYYY-MM-DD) of the last correct answer, so two hits the same day count once */
  hitDay?: string;
  /** options picked when missing it, most recent last (max 5) */
  picks?: number[];
  cause?: ErrorCause;
  /** added by a correct answer given with the hint (low severity: one clean hit when due clears it) */
  hinted?: boolean;
  /** id of the last simulacro in which it was missed */
  sim?: string;
}

/** Question as served to the Tabla de errores (bank entry with area/section derived from its lesson). */
export type ErrorQuestion = Question & { lesson?: string; area: string; section: string };

/** "Cómo no volver a fallar": the lesson behind a question and its review callouts, rendered to HTML. */
export interface LessonTips {
  id: string;
  title: string;
  /** section key, e.g. "redes/seguridad" */
  section: string;
  sectionTitle: string;
  importante: string[];
  error: string[];
}

const MAX_PICKS = 5;

/** Correct answers on distinct days needed to clear an error from the table. */
export const HITS_TO_CLEAR = 2;

/** Days until the next review, indexed by hits since the last miss (0 = just missed). */
export const REVIEW_DAYS = [1, 3, 7];

/** Start (00:00 local) of the calendar day `days` after the day of `now`. */
function startOfDayIn(now: number, days: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

function reviewDays(hits: number): number {
  return REVIEW_DAYS[Math.min(hits, REVIEW_DAYS.length - 1)];
}

/** Whole local calendar days from the day of `from` to the day of `to`. */
function calendarDaysBetween(from: number, to: number): number {
  const a = new Date(from);
  const b = new Date(to);
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86_400_000);
}

/**
 * Updates the Tabla de errores after answering questions (spaced repetition).
 * A miss adds to `count`, resets the hits and schedules a review tomorrow.
 * A correct answer counts only when the review is due (at most once per day): it schedules the next review further away and,
 * after HITS_TO_CLEAR hits on distinct days, clears the error.
 * A correct answer given with the hint (`hintedIds`) is not mastery and never counts as a hit: a question already in the
 * table stays untouched; one that was not is added as a low-severity error (review tomorrow, one clean hit clears it).
 */
export function applyErrors(
  prev: Record<string, ErrorRecord>,
  wrongIds: string[],
  rightIds: string[],
  now: number,
  picks: Record<string, number | undefined> = {},
  hintedIds: string[] = [],
): Record<string, ErrorRecord> {
  const errors = { ...prev };
  const today = dayKey(now);
  const hinted = new Set(hintedIds);
  for (const id of wrongIds) {
    const e = errors[id];
    const pick = picks[id];
    const prevPicks = e?.picks ?? [];
    const rest: Partial<ErrorRecord> = { ...e };
    delete rest.hitDay;
    delete rest.hinted;
    errors[id] = {
      ...rest,
      count: (e?.count ?? 0) + 1,
      last: now,
      hits: 0,
      due: startOfDayIn(now, reviewDays(0)),
      picks: pick === undefined ? prevPicks : [...prevPicks, pick].slice(-MAX_PICKS),
    };
  }
  for (const id of rightIds) {
    const e = errors[id];
    if (hinted.has(id)) {
      if (!e) errors[id] = { count: 1, last: now, hits: HITS_TO_CLEAR - 1, due: startOfDayIn(now, reviewDays(0)), hinted: true };
      continue;
    }
    // Only a hit when the review is due counts: right after seeing the solution, the answer is still fresh.
    if (!e || e.hitDay === today || !isDue(e, now)) continue;
    const hits = (e.hits ?? 0) + 1;
    if (hits >= HITS_TO_CLEAR) {
      delete errors[id];
      continue;
    }
    errors[id] = {
      ...e,
      count: Math.max(1, e.count - 1),
      hits,
      hitDay: today,
      due: startOfDayIn(now, reviewDays(hits)),
    };
  }
  return errors;
}

/** Marks the questions missed in a simulacro with its id, so the Tabla de errores can tell them from older errors. */
export function tagSimErrors(
  errors: Record<string, ErrorRecord>,
  wrongIds: string[],
  simId: string,
): Record<string, ErrorRecord> {
  const next = { ...errors };
  for (const id of wrongIds) if (next[id]) next[id] = { ...next[id], sim: simId };
  return next;
}

/** Errors recorded this close to a simulacro's end count as its own (simulacros saved before `sim` existed). */
const SIM_WINDOW_MS = 60_000;

/** Whether the error was missed in the given simulacro. */
export function isFromSim(rec: ErrorRecord, sim: { id: string; at: number }): boolean {
  if (rec.sim) return rec.sim === sim.id;
  return Math.abs(rec.last - sim.at) < SIM_WINDOW_MS;
}

/** Whether a tracked error should be reviewed now. */
export function isDue(rec: ErrorRecord, now: number): boolean {
  return (rec.due ?? 0) <= now;
}

/** When the error is up for review: "hoy", "mañana" or "en N días" (local calendar days). */
export function nextReviewLabel(rec: ErrorRecord, now: number): string {
  if (isDue(rec, now)) return 'hoy';
  const days = calendarDaysBetween(now, rec.due ?? 0);
  if (days <= 0) return 'hoy';
  if (days === 1) return 'mañana';
  return `en ${days} días`;
}

/** Correct answers (on distinct days) so far and how many are needed to clear the error. */
export function progressToClear(rec: ErrorRecord): { hits: number; needed: number } {
  return { hits: rec.hits ?? 0, needed: HITS_TO_CLEAR };
}
