import { describe, expect, it } from 'vitest';
import type { BankQuestion } from './bank';
import { buildSim, commitView, currentQuestionSeconds, formatClock, formatShort, goTo, paceStatus, remainingSeconds, scoreSim, simFromReview, summarize, timeStats, toReview } from './simulacro';

const make = (area: string, n: number): BankQuestion[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${area}-${i}`,
    area,
    section: `${area}/x`,
    text: 'q',
    options: ['a', 'b', 'c'],
    answer: 1,
    explanation: '',
  }));

const bank = [...make('hardware', 100), ...make('redes', 80), ...make('software', 100), ...make('lenguaje', 120)];

describe('buildSim', () => {
  it('completo respeta la composición del examen real (49/41/50 + 60)', () => {
    const sim = buildSim('completo', bank, 1000);
    expect(sim.phases).toHaveLength(2);
    expect(sim.phases[0]!.ids).toHaveLength(140);
    expect(sim.phases[0]!.minutes).toBe(420);
    expect(sim.phases[1]!.ids).toHaveLength(60);
    expect(sim.phases[1]!.minutes).toBe(120);
    const disc = sim.phases[0]!.ids;
    expect(disc.filter((id) => id.startsWith('hardware')).length).toBe(49);
    expect(disc.filter((id) => id.startsWith('redes')).length).toBe(41);
    expect(disc.filter((id) => id.startsWith('software')).length).toBe(50);
    expect(new Set(disc).size).toBe(140); // sin repetidas
  });

  it('mini simulacro usa solo su área y 3 min por reactivo', () => {
    const sim = buildSim('redes', bank, 0);
    expect(sim.phases[0]!.ids).toHaveLength(14);
    expect(sim.phases[0]!.ids.every((id) => id.startsWith('redes'))).toBe(true);
    expect(sim.phases[0]!.minutes).toBe(42);
  });

  it('si el banco es chico usa todo lo disponible', () => {
    const small = make('hardware', 5);
    expect(summarize('hardware', small).questions).toBe(5);
  });
});

describe('tiempo y calificación', () => {
  it('calcula el tiempo restante y no baja de cero', () => {
    const sim = buildSim('hardware', bank, 0); // 12 q → 36 min
    expect(remainingSeconds(sim, 60_000)).toBe(36 * 60 - 60);
    expect(remainingSeconds(sim, 10 * 3_600_000)).toBe(0);
  });

  it('formatea el reloj', () => {
    expect(formatClock(3661)).toBe('01:01:01');
    expect(formatClock(-5)).toBe('00:00:00');
  });

  it('las no contestadas cuentan como incorrectas y se agrupa por área', () => {
    const sim = buildSim('hardware', bank, 0);
    const ids = sim.phases[0]!.ids;
    sim.answers[ids[0]!] = 1; // correcta
    sim.answers[ids[1]!] = 0; // incorrecta
    const byId = new Map(bank.map((q) => [q.id, q]));
    const s = scoreSim(sim, byId);
    expect(s.total).toBe(12);
    expect(s.correct).toBe(1);
    expect(s.unanswered).toBe(10);
    expect(s.byArea.hardware).toEqual({ correct: 1, total: 12 });
    expect(s.bySection).toEqual({ 'hardware/x': { correct: 1, total: 12 } });
    expect(s.wrongIds).toHaveLength(11);
  });
});

describe('tiempo por reactivo', () => {
  // mini hardware: 12 reactivos × 3 min → objetivo 180 s por reactivo
  const base = () => buildSim('hardware', bank, 0, () => 0.5);
  const byId = new Map(bank.map((q) => [q.id, q]));

  it('acumula el tiempo al cambiar de reactivo, también al regresar', () => {
    let s = base();
    const [a, b] = s.phases[0]!.ids;
    s = goTo(s, 1, 60_000); // 60 s en a
    s = goTo(s, 0, 90_000); // 30 s en b
    s = goTo(s, 1, 100_000); // +10 s en a
    expect(s.times).toEqual({ [a!]: 70, [b!]: 30 });
    expect(currentQuestionSeconds(s, 105_000)).toBe(35);
  });

  it('goTo no cambia nada si el índice queda igual', () => {
    const s = base();
    expect(goTo(s, -3, 5000)).toBe(s);
  });

  it('commitView no cuenta tiempo durante el receso', () => {
    const s = { ...base(), between: true };
    expect(commitView(s, 50_000).times).toEqual({});
  });

  it('paceStatus compara contestadas con lo esperado', () => {
    const s = base();
    const ids = s.phases[0]!.ids;
    const answers = { [ids[0]!]: 1, [ids[1]!]: 1, [ids[2]!]: 1 };
    expect(paceStatus({ ...s, answers }, 360_000)).toMatchObject({ budget: 180, answered: 3, diff: 180 });
    expect(paceStatus({ ...s, answers }, 720_000).diff).toBe(-180);
  });

  it('timeStats promedia solo lo abierto y detecta reactivos lentos', () => {
    const s = base();
    const [a, b] = s.phases[0]!.ids;
    const t = timeStats({ ...s, times: { [a!]: 400, [b!]: 100 } }, byId);
    expect(t.avg).toBe(250);
    expect(t.target).toBe(180);
    expect(t.byArea.hardware).toEqual({ avg: 250, target: 180 });
    expect(t.slow).toEqual([{ id: a, seconds: 400, budget: 180 }]);
  });

  it('timeStats tolera simulacros guardados sin tiempos', () => {
    const { times: _, ...old } = base();
    expect(timeStats(old, byId)).toMatchObject({ avg: 0, slow: [] });
  });

  it('formatShort', () => {
    expect(formatShort(95)).toBe('1:35');
    expect(formatShort(5.6)).toBe('0:06');
  });
});

describe('review', () => {
  it('toReview + simFromReview reproduce el mismo resultado', () => {
    const sim = buildSim('redes', bank, 1000);
    const ids = sim.phases[0]!.ids;
    const done = { ...sim, finished: true, answers: { [ids[0]!]: 1, [ids[1]!]: 0 }, times: { [ids[0]!]: 30 } };
    const back = simFromReview('redes', 1000, JSON.parse(JSON.stringify(toReview(done))))!;
    const byId = new Map(bank.map((q) => [q.id, q]));
    expect(back.finished).toBe(true);
    expect(scoreSim(back, byId)).toEqual(scoreSim(done, byId));
    expect(back.times).toEqual({ [ids[0]!]: 30 });
  });

  it('simFromReview rechaza datos ausentes o mal formados', () => {
    expect(simFromReview('redes', 1, undefined)).toBeNull();
    expect(simFromReview('redes', 1, { phases: 'x', answers: {} })).toBeNull();
    expect(simFromReview('redes', 1, { phases: [{ name: 'a' }], answers: {} })).toBeNull();
  });
});
