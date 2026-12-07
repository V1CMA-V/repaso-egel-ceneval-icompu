import { describe, expect, it } from 'vitest';
import type { ErrorQuestion, LessonTips } from './errors';
import { ALL_ERRORS, dominantCause, filterKey, matchesFilter, parseFilterKey, weakSections, weakTopics, type ErrorFilter } from './topics';

const NOW = 1_000_000;

const q = (id: string, lesson: string | undefined, section = 'redes/seguridad'): ErrorQuestion => ({
  id,
  text: id,
  options: ['a', 'b', 'c'],
  answer: 0,
  explanation: '',
  lesson,
  area: section.split('/')[0]!,
  section,
});

const tip = (id: string, section: string, title: string, sectionTitle: string): LessonTips => ({
  id,
  title,
  section,
  sectionTitle,
  importante: [],
  error: [],
});

const tips = {
  firewall: tip('firewall', 'redes/seguridad', 'Firewalls', 'Seguridad'),
  cripto: tip('cripto', 'redes/seguridad', 'Criptografía', 'Seguridad'),
};

describe('weakTopics', () => {
  const questions = [
    q('q1', 'firewall'),
    q('q2', 'firewall'),
    q('q3', 'cripto'),
    q('q4', 'sql', 'datos/sql'),
    q('q5', undefined),
    q('q6', 'cripto'),
  ];
  const errors = {
    q1: { count: 1, last: 0, cause: 'confundi' as const },
    q2: { count: 1, last: 0, due: NOW + 1, cause: 'confundi' as const },
    q3: { count: 3, last: 0, due: NOW },
    q4: { count: 1, last: 0, cause: 'lei-mal' as const },
    q5: { count: 9, last: 0 },
  };

  it('agrupa por lección, cuenta vencidas y causas, y ordena por fallos', () => {
    const t = weakTopics(questions, errors, tips, NOW);
    expect(t.map((x) => x.lesson)).toEqual(['cripto', 'firewall', 'sql']);
    expect(t[0]).toMatchObject({ title: 'Criptografía', sectionTitle: 'Seguridad', questions: 1, misses: 3, due: 1, causes: {} });
    expect(t[1]).toMatchObject({ questions: 2, misses: 2, due: 1, causes: { confundi: 2 } });
    expect(t[2]).toMatchObject({ title: 'sql', section: 'datos/sql', sectionTitle: 'datos/sql' });
  });

  it('desempata por número de preguntas', () => {
    const t = weakTopics(questions, { q1: { count: 1, last: 0 }, q2: { count: 1, last: 0 }, q3: { count: 2, last: 0 } }, tips, NOW);
    expect(t.map((x) => x.lesson)).toEqual(['firewall', 'cripto']);
  });

  it('sin errores devuelve lista vacía', () => {
    expect(weakTopics(questions, {}, tips, NOW)).toEqual([]);
  });

  it('suma por sección', () => {
    const s = weakSections(weakTopics(questions, errors, tips, NOW));
    expect(s).toEqual([
      { section: 'redes/seguridad', sectionTitle: 'Seguridad', misses: 5, questions: 3 },
      { section: 'datos/sql', sectionTitle: 'datos/sql', misses: 1, questions: 1 },
    ]);
  });
});

describe('dominantCause', () => {
  it('devuelve la causa más frecuente o undefined', () => {
    expect(dominantCause({ confundi: 1, 'lei-mal': 3 })).toBe('lei-mal');
    expect(dominantCause({})).toBeUndefined();
  });
});

describe('filtro de errores', () => {
  // q7 tiene sección propia "datos/sql" pero su lección pertenece a redes/seguridad
  const q7 = q('q7', 'firewall', 'datos/sql');

  it('por lección', () => {
    const f: ErrorFilter = { kind: 'lesson', lesson: 'firewall' };
    expect(matchesFilter(q('a', 'firewall'), f, tips)).toBe(true);
    expect(matchesFilter(q('b', 'cripto'), f, tips)).toBe(false);
    expect(matchesFilter(q('c', undefined), f, tips)).toBe(false);
  });

  it('por sección usa la sección de la lección, igual que weakTopics', () => {
    const f: ErrorFilter = { kind: 'section', section: 'redes/seguridad' };
    expect(matchesFilter(q7, f, tips)).toBe(true);
    expect(matchesFilter(q('d', 'sql', 'datos/sql'), f, tips)).toBe(false);
    expect(matchesFilter(q('e', undefined), f, tips)).toBe(true);
  });

  it('todas', () => {
    expect(matchesFilter(q7, ALL_ERRORS, tips)).toBe(true);
  });

  it('filterKey y parseFilterKey son inversos', () => {
    const fs: ErrorFilter[] = [ALL_ERRORS, { kind: 'section', section: 'redes/seguridad' }, { kind: 'lesson', lesson: 'redes/seguridad/01-x' }];
    for (const f of fs) expect(parseFilterKey(filterKey(f))).toEqual(f);
    expect(parseFilterKey('basura')).toEqual(ALL_ERRORS);
  });
});
