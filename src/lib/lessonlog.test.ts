import { describe, expect, it } from 'vitest';
import { dailyHistory, goalFor, lessonStreak, lessonsByDay } from './lessonlog';

const at = (d: number, h = 10) => new Date(2026, 10, d, h).getTime();

describe('lessonsByDay', () => {
  it('agrupa por día local', () => {
    expect(lessonsByDay({ a: at(27, 9), b: at(27, 23), c: at(28) })).toEqual({ '2026-11-27': 2, '2026-11-28': 1 });
  });
});

describe('goalFor', () => {
  it('usa la meta vigente ese día y la predeterminada antes de la primera', () => {
    const goals = { '2026-11-20': 2, '2026-11-25': 4 };
    expect(goalFor(goals, '2026-11-19')).toBe(3);
    expect(goalFor(goals, '2026-11-24')).toBe(2);
    expect(goalFor(goals, '2026-11-25')).toBe(4);
    expect(goalFor(goals, '2026-11-29')).toBe(4);
  });
});

describe('dailyHistory y racha', () => {
  const goals = { '2026-11-01': 2 };
  const done = { a: at(26), b: at(26), c: at(27), d: at(28), e: at(28), f: at(29) };

  it('lista los últimos días con cumplimiento', () => {
    expect(dailyHistory(done, goals, '2026-11-29', 4)).toEqual([
      { day: '2026-11-26', count: 2, goal: 2, met: true },
      { day: '2026-11-27', count: 1, goal: 2, met: false },
      { day: '2026-11-28', count: 2, goal: 2, met: true },
      { day: '2026-11-29', count: 1, goal: 2, met: false },
    ]);
  });

  it('la racha no se rompe por un hoy aún incompleto', () => {
    expect(lessonStreak(done, goals, '2026-11-29')).toBe(1);
    expect(lessonStreak({ ...done, g: at(29) }, goals, '2026-11-29')).toBe(2);
  });
});
