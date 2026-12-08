import { sample, type BankQuestion } from './bank';
import { shuffle } from './scoring';

export type SimMode = 'completo' | 'hardware' | 'redes' | 'software' | 'lenguaje';

export interface SimPhase {
  name: string;
  minutes: number;
  ids: string[];
}

export interface SimState {
  mode: SimMode;
  phases: SimPhase[];
  phaseIdx: number;
  /** true while waiting for the user to start the next phase (receso) */
  between: boolean;
  finished: boolean;
  saved: boolean;
  startedAt: number;
  phaseStartedAt: number;
  idx: number;
  answers: Record<string, number>;
  flags: string[];
  /** segundos acumulados en cada reactivo (opcional: simulacros guardados antes no lo tienen) */
  times?: Record<string, number>;
  /** desde cuándo se está viendo el reactivo actual */
  viewStartedAt?: number;
}

export interface AreaScore {
  correct: number;
  total: number;
}

/** Reactivos del examen real (guía dic. 2026): Disciplinar = 140, Lenguaje y Comunicación = 60 (30 lectura + 30 redacción). */
export const COMPOSICION: Record<'hardware' | 'redes' | 'software', number> = { hardware: 49, redes: 41, software: 50 };
export const LENGUAJE_N = 60;
export const MINI_N: Record<'hardware' | 'redes' | 'software' | 'lenguaje', number> = {
  hardware: 12,
  redes: 14,
  software: 16,
  lenguaje: 30,
};
/** Minutos por reactivo: Disciplinar 8:30–13:00 + 14:30–17:00 = 7 h / 140; Lenguaje 17:00–19:00 = 2 h / 60. */
export const MIN_PER_Q = 3;
export const MIN_PER_Q_LANG = 2;
export const DISCIPLINAR_MINUTES = 420;
export const LENGUAJE_MINUTES = 120;
export const TARGET = 0.7;

export const SIM_INFO: Record<SimMode, { label: string; desc: string }> = {
  completo: {
    label: 'Simulacro completo',
    desc: 'Como el examen real: Disciplinar (140 reactivos, 7 h) y Lenguaje y Comunicación (60 reactivos, 2 h). Con receso entre partes. Tu avance se guarda si recargas la página.',
  },
  hardware: { label: 'Mini simulacro · Hardware', desc: 'Reactivos de Hardware con tiempo límite, sin retroalimentación hasta el final.' },
  redes: { label: 'Mini simulacro · Redes', desc: 'Reactivos de Redes con tiempo límite, sin retroalimentación hasta el final.' },
  software: { label: 'Mini simulacro · Software', desc: 'Reactivos de Software con tiempo límite, sin retroalimentación hasta el final.' },
  lenguaje: { label: 'Mini simulacro · Lenguaje', desc: 'Reactivos de Lenguaje y Comunicación con tiempo límite, sin retroalimentación hasta el final.' },
};

export const MODES: SimMode[] = ['completo', 'hardware', 'redes', 'software', 'lenguaje'];

const byArea = (bank: BankQuestion[], area: string) => bank.filter((q) => q.area === area);

function phasesFor(mode: SimMode, bank: BankQuestion[], rnd: () => number): SimPhase[] {
  if (mode === 'completo') {
    const disc = shuffle(
      (Object.keys(COMPOSICION) as (keyof typeof COMPOSICION)[]).flatMap((a) => sample(byArea(bank, a), COMPOSICION[a], rnd)),
      rnd,
    );
    const leng = sample(byArea(bank, 'lenguaje'), LENGUAJE_N, rnd);
    return [
      { name: 'Sección Disciplinar', minutes: DISCIPLINAR_MINUTES, ids: disc.map((q) => q.id) },
      { name: 'Lenguaje y Comunicación', minutes: LENGUAJE_MINUTES, ids: leng.map((q) => q.id) },
    ];
  }
  const qs = sample(byArea(bank, mode), MINI_N[mode], rnd);
  const per = mode === 'lenguaje' ? MIN_PER_Q_LANG : MIN_PER_Q;
  return [{ name: SIM_INFO[mode].label, minutes: Math.max(1, qs.length * per), ids: qs.map((q) => q.id) }];
}

/** What a mode would contain given the bank (for the selection screen). */
export function summarize(mode: SimMode, bank: BankQuestion[]) {
  const phases = phasesFor(mode, bank, () => 0.5);
  return {
    questions: phases.reduce((n, p) => n + p.ids.length, 0),
    minutes: phases.reduce((n, p) => n + p.minutes, 0),
  };
}

export function buildSim(mode: SimMode, bank: BankQuestion[], now = Date.now(), rnd: () => number = Math.random): SimState {
  return {
    mode,
    phases: phasesFor(mode, bank, rnd),
    phaseIdx: 0,
    between: false,
    finished: false,
    saved: false,
    startedAt: now,
    phaseStartedAt: now,
    idx: 0,
    answers: {},
    flags: [],
    times: {},
    viewStartedAt: now,
  };
}

export function remainingSeconds(sim: SimState, now = Date.now()): number {
  const phase = sim.phases[sim.phaseIdx];
  if (!phase) return 0;
  return Math.max(0, phase.minutes * 60 - Math.floor((now - sim.phaseStartedAt) / 1000));
}

/** Segundos objetivo por reactivo en una parte (tiempo de la parte / reactivos). */
export function budgetPerQuestion(phase: SimPhase): number {
  return phase.ids.length ? (phase.minutes * 60) / phase.ids.length : 0;
}

/** Suma al reactivo actual el tiempo que lleva en pantalla y reinicia el conteo. */
export function commitView(sim: SimState, now = Date.now()): SimState {
  const id = sim.phases[sim.phaseIdx]?.ids[sim.idx];
  const since = sim.viewStartedAt ?? now;
  const times = { ...(sim.times ?? {}) };
  if (id && !sim.between && !sim.finished) times[id] = (times[id] ?? 0) + Math.max(0, (now - since) / 1000);
  return { ...sim, times, viewStartedAt: now };
}

/** Cambia de reactivo registrando el tiempo del que se deja. */
export function goTo(sim: SimState, idx: number, now = Date.now()): SimState {
  const ids = sim.phases[sim.phaseIdx]?.ids ?? [];
  const next = Math.min(ids.length - 1, Math.max(0, idx));
  if (next === sim.idx) return sim;
  return { ...commitView(sim, now), idx: next };
}

/** Segundos que lleva el reactivo actual (acumulado + vista en curso). */
export function currentQuestionSeconds(sim: SimState, now = Date.now()): number {
  const id = sim.phases[sim.phaseIdx]?.ids[sim.idx];
  if (!id) return 0;
  return (sim.times?.[id] ?? 0) + Math.max(0, (now - (sim.viewStartedAt ?? now)) / 1000);
}

/**
 * Ritmo de la parte en curso: compara lo contestado con lo que se esperaría
 * contestar con el tiempo transcurrido. `diff` > 0 = vas adelantado (segundos de colchón).
 */
export function paceStatus(sim: SimState, now = Date.now()) {
  const phase = sim.phases[sim.phaseIdx];
  if (!phase) return { budget: 0, elapsed: 0, answered: 0, diff: 0 };
  const budget = budgetPerQuestion(phase);
  const elapsed = phase.minutes * 60 - remainingSeconds(sim, now);
  const answered = phase.ids.filter((id) => sim.answers[id] !== undefined).length;
  return { budget, elapsed, answered, diff: answered * budget - elapsed };
}

export interface TimeStats {
  /** promedio de segundos por reactivo abierto */
  avg: number;
  /** promedio objetivo, ponderado por reactivos */
  target: number;
  byArea: Record<string, { avg: number; target: number }>;
  /** reactivos que pasaron del doble del tiempo objetivo, del más lento al más rápido */
  slow: { id: string; seconds: number; budget: number }[];
}

/** Resumen de tiempos al terminar. Ignora reactivos que nunca se abrieron. */
export function timeStats(sim: SimState, byId: Map<string, BankQuestion>): TimeStats {
  const times = sim.times ?? {};
  const acc: Record<string, { sec: number; budget: number; n: number }> = {};
  const all = { sec: 0, budget: 0, n: 0 };
  const slow: TimeStats['slow'] = [];
  for (const phase of sim.phases) {
    const budget = budgetPerQuestion(phase);
    for (const id of phase.ids) {
      const sec = times[id];
      const q = byId.get(id);
      if (sec === undefined || !q) continue;
      const a = (acc[q.area] ??= { sec: 0, budget: 0, n: 0 });
      a.sec += sec;
      a.budget += budget;
      a.n++;
      all.sec += sec;
      all.budget += budget;
      all.n++;
      if (sec > budget * 2) slow.push({ id, seconds: sec, budget });
    }
  }
  const byArea: TimeStats['byArea'] = {};
  for (const [area, a] of Object.entries(acc)) byArea[area] = { avg: a.sec / a.n, target: a.budget / a.n };
  slow.sort((x, y) => y.seconds - x.seconds);
  return { avg: all.n ? all.sec / all.n : 0, target: all.n ? all.budget / all.n : 0, byArea, slow };
}

/** 95 → "1:35" */
export function formatShort(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(h)}:${p(m)}:${p(ss)}`;
}

export interface SimScore {
  byArea: Record<string, AreaScore>;
  /** per subárea ("redes/seguridad"), for the termómetro de preparación */
  bySection: Record<string, AreaScore>;
  wrongIds: string[];
  rightIds: string[];
  total: number;
  correct: number;
  unanswered: number;
}

/** Unanswered questions count as wrong. Questions missing from the bank are ignored. */
export function scoreSim(sim: SimState, byId: Map<string, BankQuestion>): SimScore {
  const result: SimScore = { byArea: {}, bySection: {}, wrongIds: [], rightIds: [], total: 0, correct: 0, unanswered: 0 };
  for (const id of sim.phases.flatMap((p) => p.ids)) {
    const q = byId.get(id);
    if (!q) continue;
    const a = (result.byArea[q.area] ??= { correct: 0, total: 0 });
    const s = (result.bySection[q.section] ??= { correct: 0, total: 0 });
    a.total++;
    s.total++;
    result.total++;
    const given = sim.answers[id];
    if (given === undefined) result.unanswered++;
    if (given === q.answer) {
      a.correct++;
      s.correct++;
      result.correct++;
      result.rightIds.push(id);
    } else {
      result.wrongIds.push(id);
    }
  }
  return result;
}

/** Lo necesario para volver a mostrar la revisión de un simulacro terminado. */
export interface SimReview {
  phases: SimPhase[];
  answers: Record<string, number>;
  times?: Record<string, number>;
}

export function toReview(sim: SimState): SimReview {
  return {
    phases: sim.phases.map(({ name, minutes, ids }) => ({ name, minutes, ids })),
    answers: sim.answers,
    ...(sim.times ? { times: sim.times } : {}),
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Rebuilds a finished, read-only SimState from a stored review. Returns null if it is missing or malformed (e.g. old or imported records). */
export function simFromReview(mode: SimMode, startedAt: number, review: unknown): SimState | null {
  if (!isRecord(review) || !Array.isArray(review.phases) || !isRecord(review.answers)) return null;
  const phases: SimPhase[] = [];
  for (const ph of review.phases) {
    if (!isRecord(ph) || typeof ph.name !== 'string' || typeof ph.minutes !== 'number' || !Array.isArray(ph.ids)) return null;
    phases.push({ name: ph.name, minutes: ph.minutes, ids: ph.ids.filter((id): id is string => typeof id === 'string') });
  }
  const nums = (o: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(o).filter((e): e is [string, number] => typeof e[1] === 'number'));
  return {
    mode,
    phases,
    phaseIdx: Math.max(0, phases.length - 1),
    between: false,
    finished: true,
    saved: true,
    startedAt,
    phaseStartedAt: startedAt,
    idx: 0,
    answers: nums(review.answers),
    flags: [],
    ...(isRecord(review.times) ? { times: nums(review.times) } : {}),
  };
}

export const pct = (s: AreaScore | undefined) => (s && s.total ? s.correct / s.total : 0);
