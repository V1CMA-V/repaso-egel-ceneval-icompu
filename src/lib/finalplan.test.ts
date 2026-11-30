import { describe, expect, it } from 'vitest';
import { allocateSlots, autoDone, buildPlan, dayKinds, planDays, regenerate, type PlanSection } from './finalplan';

const sec = (key: string, weight: number, lessons = 0, examPassed = true): PlanSection => ({
  key,
  code: key,
  title: key,
  weight,
  examPassed,
  pendingLessons: Array.from({ length: lessons }, (_, i) => ({ id: `${key}/l${i}`, title: `L${i}`, readMinutes: 10 })),
});

// 12 subáreas, ya en orden de prioridad
const sections = [
  sec('software/datos', 9, 3, false),
  sec('redes/seguridad', 7),
  sec('software/ingenieria', 6),
  sec('hardware/control', 5),
  sec('hardware/embebidos', 4),
  sec('redes/administracion', 3),
  sec('software/so', 3),
  sec('hardware/electronica', 2),
  sec('hardware/arquitectura', 2),
  sec('redes/diseno', 1),
  sec('lenguaje/lectura', 1),
  sec('lenguaje/redaccion', 0),
];

const plan = buildPlan({ today: '2026-11-29', examDay: '2026-12-09', sections });

describe('días y tipos', () => {
  it('va de hoy al día antes del examen', () => {
    expect(planDays('2026-11-29', '2026-12-09')).toHaveLength(10);
    expect(planDays('2026-11-30', '2026-12-01')).toEqual(['2026-11-30']);
    expect(planDays('2026-12-09', '2026-12-09')).toEqual([]);
  });

  it('simulacro el 4 dic, corrección el 5 y repaso ligero el 8', () => {
    const kind = (d: string) => plan.find((x) => x.day === d)!.kind;
    expect(kind('2026-12-04')).toBe('simulacro');
    expect(kind('2026-12-05')).toBe('review-sim');
    expect(kind('2026-12-08')).toBe('final');
    expect(plan.filter((d) => d.kind === 'study')).toHaveLength(7);
  });

  it('con pocos días el simulacro va lo antes posible, y no hay si ya se hizo', () => {
    expect(dayKinds(3)).toEqual(['simulacro', 'review-sim', 'final']);
    expect(dayKinds(2)).toEqual(['study', 'final']);
    expect(dayKinds(4, true)).toEqual(['study', 'study', 'study', 'final']);
  });
});

describe('reparto de subáreas', () => {
  it('cada subárea al menos una vez y las de más peso más veces', () => {
    const slots = allocateSlots(sections, 7);
    expect([...slots.values()].reduce((a, b) => a + b, 0)).toBe(14);
    for (const s of sections) expect(slots.get(s.key)).toBeGreaterThanOrEqual(1);
    expect(slots.get('software/datos')).toBeGreaterThan(slots.get('redes/diseno')!);
  });

  it('dos subáreas distintas por día de estudio, sin repetir el día siguiente', () => {
    const study = plan.filter((d) => d.kind === 'study');
    for (const d of study) {
      expect(d.sections).toHaveLength(2);
      expect(new Set(d.sections).size).toBe(2);
    }
    for (let i = 1; i < plan.length; i++) {
      for (const s of plan[i]!.sections) {
        if (plan[i]!.kind === 'study' && plan[i - 1]!.kind === 'study') expect(plan[i - 1]!.sections).not.toContain(s);
      }
    }
    const covered = new Set(study.flatMap((d) => d.sections));
    expect(covered.size).toBe(12);
  });

  it('las lecciones pendientes y el examen no aprobado se reparten sin repetirse', () => {
    const tasks = plan.flatMap((d) => d.tasks);
    const lessons = tasks.filter((t) => t.type === 'lesson').map((t) => t.lesson);
    expect(new Set(lessons).size).toBe(lessons.length);
    expect(lessons).toHaveLength(3);
    expect(tasks.filter((t) => t.type === 'exam')).toHaveLength(1);
    expect(new Set(tasks.map((t) => t.id)).size).toBe(tasks.length);
  });
});

describe('regenerar y tareas automáticas', () => {
  it('regenerar conserva los días pasados y no repite el simulacro', () => {
    const fresh = (simDone: boolean) => buildPlan({ today: '2026-12-06', examDay: '2026-12-09', sections, simDone });
    const next = regenerate(plan, fresh, '2026-12-06');
    expect(next.slice(0, 7)).toEqual(plan.slice(0, 7));
    expect(next.slice(7).map((d) => d.kind)).toEqual(['study', 'study', 'final']);
  });

  it('marca prácticas, exámenes, lecciones y simulacro según los registros', () => {
    const day = plan[0]!;
    const practice = day.tasks.find((t) => t.type === 'practice')!;
    const at = new Date(2026, 10, 29, 18).getTime();
    const ctx = { results: [], lessonDone: {}, fullSims: [] };
    expect(autoDone(practice, day.day, ctx)).toBe(false);
    const few = { ...ctx, results: [{ at, section: practice.section!, correct: 2, total: 3, source: 'practice' as const }] };
    expect(autoDone(practice, day.day, few)).toBe(false);
    const block = { ...ctx, results: [{ at, section: practice.section!, correct: 12, total: 20, source: 'practice' as const }] };
    expect(autoDone(practice, day.day, block)).toBe(true);
    expect(autoDone(practice, '2026-11-30', block)).toBe(false);

    const lesson = plan.flatMap((d) => d.tasks).find((t) => t.type === 'lesson')!;
    expect(autoDone(lesson, day.day, { ...ctx, lessonDone: { [lesson.lesson!]: 1 } })).toBe(true);

    const sim = plan.find((d) => d.kind === 'simulacro')!;
    expect(autoDone(sim.tasks[0]!, sim.day, { ...ctx, fullSims: [new Date(2026, 11, 4, 20).getTime()] })).toBe(true);
  });
});
