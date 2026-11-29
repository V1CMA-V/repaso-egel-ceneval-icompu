import { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { dayKey } from '@/lib/pomodoro';
import { dailyHistory, goalFor, lessonStreak } from '@/lib/lessonlog';
import { progress, setLessonGoal } from '@/lib/progress';

const DAYS = 14;
const weekday = new Intl.DateTimeFormat('es', { weekday: 'short' });
const longDate = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });
const toDate = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
};

/** Lessons completed per day against the daily goal the user committed to. */
export default function DailyLessons() {
  const p = useStore(progress);
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(dayKey(Date.now())), []);
  if (!today) return <div className="panel h-64" aria-hidden="true" />;

  const history = dailyHistory(p.lessonDone, p.lessonGoals, today, DAYS);
  const now = history[history.length - 1]!;
  const goal = goalFor(p.lessonGoals, today);
  const days = lessonStreak(p.lessonDone, p.lessonGoals, today);
  // Today is still open: only finished days count towards "cumplidos".
  const past = history.slice(0, -1);
  const metPast = past.filter((d) => d.met).length;
  const undated = p.lessons.filter((id) => !(id in p.lessonDone)).length;
  const max = Math.max(goal, ...history.map((d) => Math.max(d.count, d.goal)));

  return (
    <section className="space-y-4" aria-labelledby="daily-lessons">
      <h2 id="daily-lessons" className="font-display text-2xl font-extrabold">
        Lecciones por día
      </h2>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="panel p-4">
          <p className="text-xs font-bold uppercase tracking-widest text-[color:var(--muted)]">Hoy</p>
          <p className="font-display mt-1 text-3xl font-extrabold">
            <span className={now.met ? 'text-emerald-600 dark:text-emerald-400' : 'text-accent'}>{now.count}</span>/{goal} 📖
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[color:var(--line)]">
            <div
              className={`h-full rounded-full ${now.met ? 'bg-emerald-500' : 'bg-accent'}`}
              style={{ width: `${Math.min(100, (now.count / goal) * 100)}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-[color:var(--muted)]">
            {now.met ? '¡Cumpliste la meta de hoy!' : `Te faltan ${goal - now.count} para cumplir`}
          </p>
        </div>

        <div className="panel p-4">
          <label htmlFor="lesson-goal" className="text-xs font-bold uppercase tracking-widest text-[color:var(--muted)]">
            Meta diaria
          </label>
          <div className="mt-1 flex items-center gap-2">
            <button
              type="button"
              aria-label="Bajar meta"
              onClick={() => setLessonGoal(goal - 1)}
              disabled={goal <= 1}
              className="h-9 w-9 rounded-lg border border-[color:var(--line)] font-bold hover:border-accent disabled:opacity-40"
            >
              −
            </button>
            <input
              id="lesson-goal"
              type="number"
              min={1}
              max={20}
              value={goal}
              onChange={(e) => setLessonGoal(Number(e.target.value))}
              className="font-display w-16 rounded-lg border border-[color:var(--line)] bg-transparent px-2 py-1 text-center text-2xl font-extrabold"
            />
            <button
              type="button"
              aria-label="Subir meta"
              onClick={() => setLessonGoal(goal + 1)}
              disabled={goal >= 20}
              className="h-9 w-9 rounded-lg border border-[color:var(--line)] font-bold hover:border-accent disabled:opacity-40"
            >
              +
            </button>
          </div>
          <p className="mt-1 text-xs text-[color:var(--muted)]">lecciones al día · los días anteriores conservan su meta</p>
        </div>

        <div className="panel p-4">
          <p className="text-xs font-bold uppercase tracking-widest text-[color:var(--muted)]">Cumplimiento</p>
          <p className="font-display mt-1 text-3xl font-extrabold">
            <span className="text-accent">{metPast}</span>/{past.length} días
          </p>
          <p className="mt-1 text-xs text-[color:var(--muted)]">
            últimos {past.length} días · 🔥 racha {days} {days === 1 ? 'día' : 'días'}
          </p>
        </div>
      </div>

      <div className="panel p-4">
        <ol className="flex h-40 items-end gap-1.5" aria-label={`Lecciones completadas en los últimos ${DAYS} días`}>
          {history.map((d) => {
            const isToday = d.day === today;
            const color = d.met ? 'bg-emerald-500' : isToday ? 'bg-accent' : d.count > 0 ? 'bg-amber-500' : 'bg-[color:var(--line)]';
            const status = d.met ? 'cumplida' : isToday ? 'en curso' : 'no cumplida';
            return (
              <li
                key={d.day}
                className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                title={`${longDate.format(toDate(d.day))}: ${d.count}/${d.goal} · ${status}`}
              >
                <span className="sr-only">
                  {longDate.format(toDate(d.day))}: {d.count} de {d.goal} lecciones, meta {status}
                </span>
                <span aria-hidden="true" className="mb-1 text-xs font-bold">
                  {d.count > 0 ? d.count : ''}
                </span>
                <span aria-hidden="true" className="relative w-full flex-1">
                  {/* goal marker */}
                  <span
                    className="absolute inset-x-0 border-t-2 border-dashed border-[color:var(--muted)] opacity-50"
                    style={{ bottom: `${(d.goal / max) * 100}%` }}
                  />
                  <span
                    className={`absolute inset-x-0 bottom-0 rounded-t ${color}`}
                    style={{ height: d.count > 0 ? `${(d.count / max) * 100}%` : '2px' }}
                  />
                </span>
                <span aria-hidden="true" className={`mt-1 text-[10px] uppercase ${isToday ? 'font-bold text-accent' : 'text-[color:var(--muted)]'}`}>
                  {isToday ? 'hoy' : weekday.format(toDate(d.day)).replace('.', '')}
                </span>
                <span aria-hidden="true" className="text-[10px]">{d.met ? '✓' : isToday ? '' : '✗'}</span>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-xs text-[color:var(--muted)]">
          Verde: meta cumplida · ámbar: avanzaste sin llegar a la meta · línea punteada: meta de ese día.
          {undated > 0 &&
            ` ${undated} ${undated === 1 ? 'lección se marcó' : 'lecciones se marcaron'} antes de registrar fechas y no aparecen aquí.`}
        </p>
      </div>
    </section>
  );
}
