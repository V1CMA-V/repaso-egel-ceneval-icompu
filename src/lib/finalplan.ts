import { EXAM_MIN_PER_SECTION, PRACTICE_MIN_PER_LESSON } from './plan';
import { dayKey, shiftDay } from './pomodoro';
import type { ResultEntry } from './readiness';

export type DayKind = 'study' | 'simulacro' | 'review-sim' | 'final';
export type TaskType = 'lesson' | 'practice' | 'exam' | 'sheet' | 'flashcards' | 'errors' | 'simulacro' | 'sim-review' | 'rest';

export interface PlanTask {
  /** stable across regenerations: `${day}:${type}:${ref}` */
  id: string;
  type: TaskType;
  label: string;
  href: string;
  minutes: number;
  section?: string;
  lesson?: string;
}

export interface PlanDay {
  day: string; // YYYY-MM-DD
  kind: DayKind;
  sections: string[];
  tasks: PlanTask[];
}

export interface FinalPlanState {
  createdAt: number;
  days: PlanDay[];
}

/** A subárea as the plan sees it, in priority order (most to gain first). */
export interface PlanSection {
  key: string;
  code: string;
  title: string;
  /** relative need of study (points to gain) */
  weight: number;
  pendingLessons: { id: string; title: string; readMinutes: number }[];
  examPassed: boolean;
}

export const FOCUS_PER_DAY = 2;
export const PRACTICE_QUESTIONS = 20;
const PRACTICE_MIN = 30;
const SHEET_MIN = 15;
const FLASHCARDS_MIN = 15;
const ERRORS_MIN = 20;
const SIM_MIN = 9 * 60;
/** The full simulacro goes this many days before the exam (with a day after to review it). */
const SIM_DAYS_BEFORE = 5;

export const DAY_KIND_LABEL: Record<DayKind, string> = {
  study: 'Estudio',
  simulacro: 'Simulacro completo',
  'review-sim': 'Corregir el simulacro',
  final: 'Repaso final',
};

/** Days from `today` to the day before the exam, inclusive. */
export function planDays(today: string, examDay: string): string[] {
  const out: string[] = [];
  for (let d = today; d < examDay; d = shiftDay(d, 1)) out.push(d);
  return out;
}

/** Kind of each day: last one light, the simulacro SIM_DAYS_BEFORE days before the exam and its review the day after. */
export function dayKinds(n: number, simDone = false): DayKind[] {
  const kinds: DayKind[] = Array.from({ length: n }, () => 'study');
  if (n === 0) return kinds;
  kinds[n - 1] = 'final';
  if (!simDone && n >= 3) {
    const s = Math.max(0, n - SIM_DAYS_BEFORE);
    kinds[s] = 'simulacro';
    kinds[s + 1] = 'review-sim';
  }
  return kinds;
}

/**
 * How many focus slots each section gets: at least one each (if there is room), the rest in proportion
 * to its weight, never more than can fit without repeating on consecutive days.
 */
export function allocateSlots(sections: PlanSection[], studyDays: number): Map<string, number> {
  const slots = studyDays * FOCUS_PER_DAY;
  const cap = Math.ceil(studyDays / 2);
  const out = new Map<string, number>();
  if (slots === 0 || sections.length === 0) return out;
  const base = sections.slice(0, Math.min(sections.length, slots));
  for (const s of base) out.set(s.key, 1);
  let left = slots - base.length;
  const w = (s: PlanSection) => Math.max(0.5, s.weight);
  while (left > 0) {
    // Give the next slot to the section with the highest weight per slot already given.
    let best: PlanSection | null = null;
    for (const s of base) {
      const have = out.get(s.key)!;
      if (have >= cap) continue;
      if (!best || w(s) / (have + 1) > w(best) / (out.get(best.key)! + 1)) best = s;
    }
    if (!best) break;
    out.set(best.key, out.get(best.key)! + 1);
    left--;
  }
  return out;
}

const fixedTasks = (day: string): PlanTask[] => [
  { id: `${day}:flashcards:`, type: 'flashcards', label: 'Flashcards del día', href: '/flashcards', minutes: FLASHCARDS_MIN },
  { id: `${day}:errors:`, type: 'errors', label: 'Errores para hoy', href: '/errores', minutes: ERRORS_MIN },
];

const sheetTask = (day: string, s: PlanSection): PlanTask => ({
  id: `${day}:sheet:${s.key}`,
  type: 'sheet',
  label: `Hoja de repaso ${s.code} ${s.title}`,
  href: `/repaso/${s.key}`,
  minutes: SHEET_MIN,
  section: s.key,
});

/**
 * Day-by-day plan until the exam. `sections` must come in priority order.
 * Pass `simDone` when the full simulacro was already done in an earlier (kept) day.
 */
export function buildPlan({
  today,
  examDay,
  sections,
  simDone = false,
}: {
  today: string;
  examDay: string;
  sections: PlanSection[];
  simDone?: boolean;
}): PlanDay[] {
  const days = planDays(today, examDay);
  const kinds = dayKinds(days.length, simDone);
  const studyDays = kinds.filter((k) => k === 'study').length;
  const remaining = allocateSlots(sections, studyDays);
  const byKey = new Map(sections.map((s) => [s.key, s]));
  const order = new Map(sections.map((s, i) => [s.key, i]));
  const assignedLessons = new Set<string>();
  const scheduledExams = new Set<string>();
  let prev: string[] = [];

  return days.map((day, i) => {
    const kind = kinds[i]!;
    if (kind === 'simulacro') {
      prev = [];
      return {
        day,
        kind,
        sections: [],
        tasks: [
          { id: `${day}:simulacro:`, type: 'simulacro', label: 'Simulacro completo (200 reactivos, 9 h)', href: '/simulacro', minutes: SIM_MIN },
        ],
      };
    }
    if (kind === 'review-sim' || kind === 'final') {
      const top = sections.slice(0, kind === 'final' ? 3 : 2);
      prev = [];
      const tasks: PlanTask[] =
        kind === 'review-sim'
          ? [
              { id: `${day}:sim-review:`, type: 'sim-review', label: 'Corrige los errores del simulacro', href: '/errores', minutes: 90 },
              ...top.map((s) => sheetTask(day, s)),
              fixedTasks(day)[0]!,
            ]
          : [
              ...top.map((s) => sheetTask(day, s)),
              ...fixedTasks(day),
              { id: `${day}:rest:`, type: 'rest', label: 'Prepara identificación y pase, y descansa temprano', href: '/plan', minutes: 0 },
            ];
      return { day, kind, sections: top.map((s) => s.key), tasks };
    }

    // Study day: the sections with the most slots left, not studied the day before.
    const pickable = (allowRepeat: boolean) =>
      sections
        .filter((s) => (remaining.get(s.key) ?? 0) > 0 && (allowRepeat || !prev.includes(s.key)))
        .sort((a, b) => remaining.get(b.key)! - remaining.get(a.key)! || order.get(a.key)! - order.get(b.key)!);
    const focus: PlanSection[] = [];
    for (const allowRepeat of [false, true]) {
      for (const s of pickable(allowRepeat)) {
        if (focus.length < FOCUS_PER_DAY && !focus.includes(s)) focus.push(s);
      }
    }
    for (const s of focus) remaining.set(s.key, remaining.get(s.key)! - 1);
    prev = focus.map((s) => s.key);

    const tasks: PlanTask[] = [];
    for (const s of focus) {
      const sec = byKey.get(s.key)!;
      for (const l of sec.pendingLessons.filter((x) => !assignedLessons.has(x.id)).slice(0, 2)) {
        assignedLessons.add(l.id);
        tasks.push({
          id: `${day}:lesson:${l.id}`,
          type: 'lesson',
          label: `Lección: ${l.title}`,
          href: `/leccion/${l.id}`,
          minutes: l.readMinutes + PRACTICE_MIN_PER_LESSON,
          section: s.key,
          lesson: l.id,
        });
      }
      tasks.push({
        id: `${day}:practice:${s.key}`,
        type: 'practice',
        label: `Práctica de ${PRACTICE_QUESTIONS} preguntas: ${s.code} ${s.title}`,
        href: `/practica?section=${encodeURIComponent(s.key)}`,
        minutes: PRACTICE_MIN,
        section: s.key,
      });
      if (!sec.examPassed && !scheduledExams.has(s.key)) {
        scheduledExams.add(s.key);
        tasks.push({
          id: `${day}:exam:${s.key}`,
          type: 'exam',
          label: `Examen de sección ${s.code}`,
          href: `/examen/${s.key}`,
          minutes: EXAM_MIN_PER_SECTION,
          section: s.key,
        });
      }
      tasks.push(sheetTask(day, s));
    }
    tasks.push(...fixedTasks(day));
    return { day, kind, sections: focus.map((s) => s.key), tasks };
  });
}

/** Keeps the days before `today` of an existing plan and plans again from today on. */
export function regenerate(prev: PlanDay[], fresh: (simDone: boolean) => PlanDay[], today: string): PlanDay[] {
  const past = prev.filter((d) => d.day < today);
  const simDone = past.some((d) => d.kind === 'simulacro');
  return [...past, ...fresh(simDone)];
}

export interface DoneContext {
  results: ResultEntry[];
  lessonDone: Record<string, number>;
  /** timestamps of finished full simulacros */
  fullSims: number[];
}

/** Whether the app's own records show the task as done (on its day, except lessons, which count any day). */
export function autoDone(task: PlanTask, day: string, ctx: DoneContext): boolean {
  switch (task.type) {
    case 'lesson':
      return !!task.lesson && task.lesson in ctx.lessonDone;
    case 'practice': {
      // A mixed practice touches many sections with a few questions each: require a real block of that section.
      const n = ctx.results
        .filter((r) => r.section === task.section && r.source !== 'sim' && dayKey(r.at) === day)
        .reduce((sum, r) => sum + r.total, 0);
      return n >= PRACTICE_QUESTIONS / 2;
    }
    case 'exam':
      return ctx.results.some((r) => r.section === task.section && r.source === 'exam' && dayKey(r.at) === day);
    case 'simulacro':
      return ctx.fullSims.some((at) => dayKey(at) === day);
    default:
      return false;
  }
}

export const isTaskDone = (task: PlanTask, day: string, ctx: DoneContext, manual: Record<string, boolean>) =>
  !!manual[task.id] || autoDone(task, day, ctx);

export const dayMinutes = (d: PlanDay) => d.tasks.reduce((n, t) => n + t.minutes, 0);
