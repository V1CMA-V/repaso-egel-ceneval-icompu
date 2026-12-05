import { describe, expect, it } from 'vitest';
import { parseProgress } from './progress';

describe('parseProgress', () => {
  it('acepta un progreso exportado y descarta campos ajenos', () => {
    const p = parseProgress(JSON.stringify({ lessons: ['a/b/01'], exams: { 'a/b': { best: 5, total: 10, passed: false, attempts: [] } }, foo: 1 }));
    expect(p.lessons).toEqual(['a/b/01']);
    expect(Object.keys(p.exams)).toEqual(['a/b']);
    expect(p.sims).toEqual([]);
    expect('foo' in p).toBe(false);
  });

  it('rechaza un JSON que no es progreso', () => {
    expect(() => parseProgress(JSON.stringify({ numStartups: 2, projects: {} }))).toThrow();
    expect(() => parseProgress('[]')).toThrow();
    expect(() => parseProgress('no json')).toThrow();
  });

  it('corrige campos con tipo equivocado', () => {
    const p = parseProgress(JSON.stringify({ lessons: [], exams: {}, sims: 'x', studyBlock: '3', finalPlan: [] }));
    expect(p.sims).toEqual([]);
    expect(p.studyBlock).toBe(0);
    expect(p.finalPlan).toBeNull();
  });
});
