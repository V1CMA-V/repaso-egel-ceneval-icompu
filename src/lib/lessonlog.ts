import { dayKey, shiftDay } from './pomodoro';

/** Lessons per day used until the user sets their own goal. */
export const DEFAULT_LESSON_GOAL = 3;

/** Completed lessons per local day (YYYY-MM-DD), from lesson id → completion timestamp. */
export function lessonsByDay(doneAt: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const ts of Object.values(doneAt)) {
    const k = dayKey(ts);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

/**
 * Goal in effect on a day. `goals` maps the day a goal was set to its value, so changing the goal
 * today does not rewrite whether past days were met.
 */
export function goalFor(goals: Record<string, number>, day: string, fallback = DEFAULT_LESSON_GOAL): number {
  let best: string | null = null;
  for (const k of Object.keys(goals)) if (k <= day && (best === null || k > best)) best = k;
  return Math.max(1, best === null ? fallback : (goals[best] ?? fallback));
}

export interface DayLessons {
  day: string;
  count: number;
  goal: number;
  met: boolean;
}

/** The last `n` days ending today, oldest first. */
export function dailyHistory(doneAt: Record<string, number>, goals: Record<string, number>, today: string, n: number): DayLessons[] {
  const byDay = lessonsByDay(doneAt);
  const out: DayLessons[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const day = shiftDay(today, -i);
    const count = byDay[day] ?? 0;
    const goal = goalFor(goals, day);
    out.push({ day, count, goal, met: count >= goal });
  }
  return out;
}

/** Consecutive days meeting the lesson goal. If today is not met yet, it counts up to yesterday. */
export function lessonStreak(doneAt: Record<string, number>, goals: Record<string, number>, today: string): number {
  const byDay = lessonsByDay(doneAt);
  const met = (k: string) => (byDay[k] ?? 0) >= goalFor(goals, k);
  let day = met(today) ? today : shiftDay(today, -1);
  let n = 0;
  while (met(day)) {
    n++;
    day = shiftDay(day, -1);
  }
  return n;
}
