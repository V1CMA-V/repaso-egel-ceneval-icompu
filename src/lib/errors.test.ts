import { describe, expect, it } from 'vitest';
import {
  HITS_TO_CLEAR,
  REVIEW_DAYS,
  applyErrors,
  isDue,
  isFromSim,
  tagSimErrors,
  nextReviewLabel,
  progressToClear,
  type ErrorRecord,
} from './errors';

const at = (d: number, h = 10) => new Date(2026, 10, d, h).getTime();
const midnight = (d: number) => new Date(2026, 10, d).getTime();

describe('constantes', () => {
  it('se limpia con dos aciertos y repasa a 1, 3 y 7 días', () => {
    expect(HITS_TO_CLEAR).toBe(2);
    expect(REVIEW_DAYS).toEqual([1, 3, 7]);
  });
});

describe('applyErrors: fallos', () => {
  it('un fallo nuevo se registra y se repasa mañana a primera hora', () => {
    const r = applyErrors({}, ['q1'], [], at(10, 18), { q1: 2 });
    expect(r.q1).toEqual({ count: 1, last: at(10, 18), hits: 0, due: midnight(11), picks: [2] });
    expect(isDue(r.q1, at(10, 23))).toBe(false);
    expect(isDue(r.q1, at(11, 7))).toBe(true);
  });

  it('otro fallo suma, reinicia aciertos, borra hitDay y conserva la causa', () => {
    const prev: Record<string, ErrorRecord> = {
      q1: { count: 2, last: at(1), hits: 1, hitDay: '2026-11-05', due: midnight(8), picks: [1], cause: 'confundi' },
    };
    const r = applyErrors(prev, ['q1'], [], at(6), { q1: 3 });
    expect(r.q1).toEqual({ count: 3, last: at(6), hits: 0, due: midnight(7), picks: [1, 3], cause: 'confundi' });
    expect('hitDay' in r.q1).toBe(false);
  });

  it('guarda como máximo las 5 opciones más recientes', () => {
    let r: Record<string, ErrorRecord> = {};
    for (let i = 0; i < 7; i++) r = applyErrors(r, ['q1'], [], at(1 + i), { q1: i });
    expect(r.q1.picks).toEqual([2, 3, 4, 5, 6]);
    expect(r.q1.count).toBe(7);
  });

  it('sin opción elegida conserva las anteriores', () => {
    const r = applyErrors({ q1: { count: 1, last: at(1), picks: [0] } }, ['q1'], [], at(2));
    expect(r.q1.picks).toEqual([0]);
  });

  it('no muta el estado anterior', () => {
    const prev = { q1: { count: 1, last: at(1), hits: 1, hitDay: '2026-11-01' } };
    applyErrors(prev, ['q1'], [], at(2));
    expect(prev.q1).toEqual({ count: 1, last: at(1), hits: 1, hitDay: '2026-11-01' });
  });
});

describe('applyErrors: aciertos', () => {
  const missed = (d: number) => applyErrors({}, ['q1'], [], at(d), { q1: 1 });

  it('ignora aciertos en preguntas que no están en la tabla', () => {
    expect(applyErrors({}, [], ['q9'], at(1))).toEqual({});
  });

  it('el primer acierto cuenta, baja count (mín. 1) y repasa en 3 días', () => {
    const r = applyErrors(missed(10), [], ['q1'], at(11, 20));
    expect(r.q1).toMatchObject({ count: 1, hits: 1, hitDay: '2026-11-11', due: midnight(14) });
    const two = applyErrors({ q1: { count: 3, last: at(1) } }, [], ['q1'], at(11));
    expect(two.q1.count).toBe(2);
  });

  it('un segundo acierto el mismo día no cambia nada', () => {
    const once = applyErrors(missed(10), [], ['q1'], at(11, 9));
    const twice = applyErrors(once, [], ['q1'], at(11, 23));
    expect(twice).toEqual(once);
  });

  it('acertar antes de la fecha de repaso no cuenta (p. ej. el mismo día del fallo)', () => {
    const m = missed(10);
    expect(applyErrors(m, [], ['q1'], at(10, 11))).toEqual(m);
    const once = applyErrors(m, [], ['q1'], at(11));
    expect(applyErrors(once, [], ['q1'], at(13))).toEqual(once);
  });

  it('dos aciertos en días distintos limpian el error', () => {
    const once = applyErrors(missed(10), [], ['q1'], at(11));
    const cleared = applyErrors(once, [], ['q1'], at(14));
    expect(cleared.q1).toBeUndefined();
  });

  it('un fallo entre aciertos reinicia el progreso', () => {
    const once = applyErrors(missed(10), [], ['q1'], at(11));
    const again = applyErrors(once, ['q1'], [], at(12));
    expect(again.q1).toMatchObject({ hits: 0, count: 2, due: midnight(13) });
    const hit = applyErrors(again, [], ['q1'], at(13));
    expect(hit.q1).toMatchObject({ hits: 1, count: 1 });
    expect(applyErrors(hit, [], ['q1'], at(16)).q1).toBeUndefined();
  });

  it('registros antiguos sin hits ni due funcionan', () => {
    const legacy: Record<string, ErrorRecord> = { q1: { count: 2, last: at(1), picks: [0] } };
    expect(isDue(legacy.q1, at(1))).toBe(true);
    expect(nextReviewLabel(legacy.q1, at(1))).toBe('hoy');
    expect(progressToClear(legacy.q1)).toEqual({ hits: 0, needed: 2 });
    const r = applyErrors(legacy, [], ['q1'], at(5));
    expect(r.q1).toEqual({ count: 1, last: at(1), picks: [0], hits: 1, hitDay: '2026-11-05', due: midnight(8) });
    expect(applyErrors(r, [], ['q1'], at(8)).q1).toBeUndefined();
  });

  it('fallos y aciertos de varias preguntas a la vez', () => {
    const prev = applyErrors({}, ['a', 'b'], [], at(1));
    const r = applyErrors(prev, ['c'], ['a'], at(2));
    expect(Object.keys(r).sort()).toEqual(['a', 'b', 'c']);
    expect(r.a.hits).toBe(1);
    expect(r.b.hits).toBe(0);
  });
});

describe('applyErrors: aciertos con pista', () => {
  const missed = (d: number) => applyErrors({}, ['q1'], [], at(d), { q1: 1 });

  it('una pregunta nueva acertada con pista entra como error leve: repaso mañana y un acierto limpio la saca', () => {
    const r = applyErrors({}, [], ['q1'], at(10, 18), {}, ['q1']);
    expect(r.q1).toEqual({ count: 1, last: at(10, 18), hits: HITS_TO_CLEAR - 1, due: midnight(11), hinted: true });
    expect(isDue(r.q1, at(10, 23))).toBe(false);
    expect(applyErrors(r, [], ['q1'], at(11)).q1).toBeUndefined();
  });

  it('con pista no suma acierto ni la saca de la tabla aunque toque repaso', () => {
    const m = missed(10);
    expect(applyErrors(m, [], ['q1'], at(11), {}, ['q1'])).toEqual(m);
    const once = applyErrors(m, [], ['q1'], at(11));
    expect(applyErrors(once, [], ['q1'], at(14), {}, ['q1'])).toEqual(once);
  });

  it('acertar con pista otra vez no la reprograma', () => {
    const r = applyErrors({}, [], ['q1'], at(10), {}, ['q1']);
    expect(applyErrors(r, [], ['q1'], at(12), {}, ['q1'])).toEqual(r);
  });

  it('un fallo posterior la convierte en error normal (sin la marca de pista)', () => {
    const r = applyErrors({}, [], ['q1'], at(10), {}, ['q1']);
    const miss = applyErrors(r, ['q1'], [], at(11), { q1: 2 });
    expect(miss.q1).toMatchObject({ count: 2, hits: 0, due: midnight(12), picks: [2] });
    expect('hinted' in miss.q1).toBe(false);
  });

  it('fallar con pista cuenta como fallo normal', () => {
    const r = applyErrors({}, ['q1'], [], at(10), { q1: 0 }, ['q1']);
    expect(r.q1).toEqual({ count: 1, last: at(10), hits: 0, due: midnight(11), picks: [0] });
  });

  it('solo afecta a las preguntas con pista', () => {
    const prev = { ...missed(1), q2: applyErrors({}, ['q2'], [], at(1)).q2 };
    const r = applyErrors(prev, [], ['q1', 'q2', 'q3'], at(5), {}, ['q2', 'q3']);
    expect(r.q1.hits).toBe(1);
    expect(r.q2).toEqual(prev.q2);
    expect(r.q3).toMatchObject({ hinted: true, hits: HITS_TO_CLEAR - 1 });
  });
});

describe('nextReviewLabel', () => {
  const rec = (due?: number): ErrorRecord => ({ count: 1, last: at(1), due });

  it('hoy, mañana o en N días según el calendario local', () => {
    expect(nextReviewLabel(rec(midnight(10)), at(10, 8))).toBe('hoy');
    expect(nextReviewLabel(rec(midnight(5)), at(10))).toBe('hoy');
    expect(nextReviewLabel(rec(midnight(11)), at(10, 23))).toBe('mañana');
    expect(nextReviewLabel(rec(midnight(11)), at(10, 0))).toBe('mañana');
    expect(nextReviewLabel(rec(midnight(13)), at(10, 22))).toBe('en 3 días');
    expect(nextReviewLabel(rec(midnight(17)), at(10, 1))).toBe('en 7 días');
  });

  it('cruza fin de mes', () => {
    expect(nextReviewLabel(rec(new Date(2026, 11, 2).getTime()), at(29))).toBe('en 3 días');
  });

  it('coincide con lo programado por applyErrors', () => {
    const r = applyErrors({}, ['q1'], [], at(10, 21));
    expect(nextReviewLabel(r.q1, at(10, 21))).toBe('mañana');
    const hit = applyErrors(r, [], ['q1'], at(11, 9));
    expect(nextReviewLabel(hit.q1, at(11, 9))).toBe('en 3 días');
  });
});

describe('progressToClear', () => {
  it('devuelve aciertos y los necesarios', () => {
    expect(progressToClear({ count: 1, last: 0, hits: 1 })).toEqual({ hits: 1, needed: HITS_TO_CLEAR });
  });
});

describe('errores de simulacro', () => {
  it('tagSimErrors marca solo los fallos que siguen en la tabla', () => {
    const prev: Record<string, ErrorRecord> = { q1: { count: 1, last: at(1) }, q2: { count: 2, last: at(1) } };
    const r = tagSimErrors(prev, ['q1', 'q9'], 'sim-1');
    expect(r.q1.sim).toBe('sim-1');
    expect(r.q2.sim).toBeUndefined();
    expect('q9' in r).toBe(false);
    expect(prev.q1.sim).toBeUndefined();
  });

  it('isFromSim usa la marca y, sin ella, la hora del simulacro', () => {
    const sim = { id: 'sim-2', at: at(5) };
    expect(isFromSim({ count: 1, last: at(1), sim: 'sim-2' }, sim)).toBe(true);
    expect(isFromSim({ count: 1, last: at(5), sim: 'sim-1' }, sim)).toBe(false);
    expect(isFromSim({ count: 1, last: at(5) + 500 }, sim)).toBe(true);
    expect(isFromSim({ count: 1, last: at(4) }, sim)).toBe(false);
  });

  it('un fallo posterior conserva la marca del simulacro', () => {
    const r = applyErrors({ q1: { count: 1, last: at(1), sim: 'sim-1' } }, ['q1'], [], at(3));
    expect(r.q1.sim).toBe('sim-1');
  });
});
