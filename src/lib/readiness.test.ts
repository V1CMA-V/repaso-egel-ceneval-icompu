import { describe, expect, it } from 'vitest';
import type { AreaMeta } from './curriculum';
import {
  MAX_RESULTS,
  appendResults,
  examEstimate,
  priorities,
  readiness,
  sectionAccuracy,
  type ResultEntry,
} from './readiness';

const r = (section: string, correct: number, total: number, at = 0): ResultEntry => ({ at, section, correct, total, source: 'practice' });

const areas: AreaMeta[] = [
  {
    slug: 'redes',
    title: 'Redes',
    weight: '',
    reactivos: 30,
    sections: [
      { key: 'redes/a', slug: 'a', code: '2.1', title: 'A', reactivos: 10 },
      { key: 'redes/b', slug: 'b', code: '2.2', title: 'B', reactivos: 20 },
      { key: 'redes/c', slug: 'c', code: '2.3', title: 'C' }, // sin reactivos: no cuenta
    ],
  },
  {
    slug: 'lenguaje',
    title: 'Lenguaje',
    weight: '',
    reactivos: 30,
    sections: [{ key: 'lenguaje/l', slug: 'l', code: 'L.1', title: 'L', reactivos: 30 }],
  },
];

describe('sectionAccuracy', () => {
  it('usa los bloques más recientes hasta ~30 preguntas', () => {
    const results = [r('redes/a', 0, 20), r('redes/a', 10, 10), r('redes/a', 20, 20)];
    expect(sectionAccuracy(results, 'redes/a')).toEqual({ acc: 1, n: 30, confidence: 'high', fromExam: false });
  });
  it('sin resultados usa el mejor examen de sección con confianza baja', () => {
    expect(sectionAccuracy([], 'redes/a', { best: 9, total: 12 })).toEqual({ acc: 0.75, n: 12, confidence: 'low', fromExam: true });
    expect(sectionAccuracy([], 'redes/a').confidence).toBe('none');
  });
  it('la confianza depende de cuántas preguntas hay', () => {
    expect(sectionAccuracy([r('redes/a', 5, 8)], 'redes/a').confidence).toBe('low');
    expect(sectionAccuracy([r('redes/a', 5, 20)], 'redes/a').confidence).toBe('medium');
  });
});

describe('readiness y estimación', () => {
  it('pondera por reactivos, ignora secciones sin reactivos y mide la cobertura', () => {
    const rows = readiness([r('redes/a', 10, 10), r('redes/b', 15, 30)], {}, areas);
    expect(rows.map((x) => x.key)).toEqual(['redes/a', 'redes/b', 'lenguaje/l']);
    const est = examEstimate(rows);
    // (1 × 10 + 0.5 × 20) / 30
    expect(est.disciplinar.ratio).toBeCloseTo(2 / 3);
    expect(est.disciplinar.coverage).toBe(1);
    expect(est.disciplinar.preliminary).toBe(false);
    expect(est.disciplinar.level).toBe('Satisfactorio');
    expect(est.passing).toBe(true);
    expect(est.lenguaje.index).toBeNull();
  });

  it('marca como preliminar con poca cobertura', () => {
    const est = examEstimate(readiness([r('redes/a', 10, 10)], {}, areas));
    expect(est.disciplinar.coverage).toBeCloseTo(1 / 3);
    expect(est.disciplinar.preliminary).toBe(true);
  });

  it('prioriza lo que no tiene datos y luego los puntos por ganar', () => {
    const rows = readiness([r('redes/a', 2, 10), r('redes/b', 18, 20)], {}, areas);
    const a = rows.find((x) => x.key === 'redes/a')!;
    expect(a.pointsToGain).toBeCloseTo(10 * (0.85 - 0.2));
    expect(rows.find((x) => x.key === 'redes/b')!.pointsToGain).toBe(0);
    expect(priorities(rows).map((x) => x.key)).toEqual(['lenguaje/l', 'redes/a', 'redes/b']);
  });
});

describe('appendResults', () => {
  it('descarta bloques vacíos y conserva solo los más recientes', () => {
    const many = Array.from({ length: MAX_RESULTS }, (_, i) => r('redes/a', 1, 1, i));
    const next = appendResults(many, [r('redes/a', 0, 0), r('redes/b', 1, 1, 999)]);
    expect(next).toHaveLength(MAX_RESULTS);
    expect(next.at(-1)!.at).toBe(999);
    expect(next[0]!.at).toBe(1);
  });
});
