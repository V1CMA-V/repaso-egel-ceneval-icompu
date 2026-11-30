import { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { EXAM_START, findSection } from '@/lib/curriculum';
import {
  DAY_KIND_LABEL,
  buildPlan,
  dayMinutes,
  isTaskDone,
  regenerate,
  type DoneContext,
  type PlanDay,
  type PlanSection,
} from '@/lib/finalplan';
import { formatDuration } from '@/lib/plan';
import { dayKey } from '@/lib/pomodoro';
import { priorities, readiness } from '@/lib/readiness';
import { progress, setFinalPlan, togglePlanTask, type Progress } from '@/lib/progress';
import type { SidebarArea } from './Sidebar';

const longDate = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });
const toDate = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
};
const sectionName = (key: string) => {
  const s = findSection(key);
  return s ? `${s.code} ${s.title}` : key;
};

/** Sections in priority order with what is still pending in each, as the plan generator needs them. */
function planSections(p: Progress, areas: SidebarArea[]): PlanSection[] {
  const done = new Set(p.lessons);
  const lessonsBy = new Map(areas.flatMap((a) => a.sections.map((s) => [s.key, s.lessons] as const)));
  return priorities(readiness(p.results, p.exams)).map((r) => ({
    key: r.key,
    code: r.code,
    title: r.title,
    // Passing depends on Disciplinar, so Lenguaje gets half the study weight (it still appears at least once).
    weight: r.area === 'lenguaje' ? r.pointsToGain / 2 : r.pointsToGain,
    examPassed: !!p.exams[r.key]?.passed || (lessonsBy.get(r.key)?.length ?? 0) === 0,
    pendingLessons: (lessonsBy.get(r.key) ?? []).filter((l) => !done.has(l.id)),
  })).sort((a, b) => b.weight - a.weight);
}

function DayCard({
  d,
  index,
  today,
  ctx,
  manual,
  open,
  onToggle,
}: {
  d: PlanDay;
  index: number;
  today: string;
  ctx: DoneContext;
  manual: Record<string, boolean>;
  open: boolean;
  onToggle: () => void;
}) {
  const done = d.tasks.filter((t) => isTaskDone(t, d.day, ctx, manual)).length;
  const total = d.tasks.length;
  const isToday = d.day === today;
  const past = d.day < today;
  const complete = done === total;
  const status = complete ? '✓ cumplido' : past ? `✗ faltaron ${total - done}` : isToday ? 'hoy' : '';

  return (
    <li className={`panel p-4 ${isToday ? 'border-accent' : ''} ${past && complete ? 'opacity-70' : ''}`}>
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-1 text-left">
        <span className="text-xs font-bold uppercase tracking-widest text-[color:var(--muted)]">Día {index + 1}</span>
        <span className="font-display text-lg font-extrabold first-letter:uppercase">{longDate.format(toDate(d.day))}</span>
        <span className="rounded bg-accent/15 px-2 py-0.5 text-xs font-bold text-accent">{DAY_KIND_LABEL[d.kind]}</span>
        <span
          className={`ml-auto text-xs font-bold ${
            complete ? 'text-emerald-600 dark:text-emerald-400' : past ? 'text-red-500' : 'text-[color:var(--muted)]'
          }`}
        >
          {done}/{total} {status && `· ${status}`}
        </span>
        {d.sections.length > 0 && (
          <span className="basis-full text-sm text-[color:var(--muted)]">
            {d.kind === 'study' ? 'Foco: ' : 'Repasa: '}
            {d.sections.map(sectionName).join(' + ')} · ≈ {formatDuration(dayMinutes(d))}
          </span>
        )}
      </button>

      {open && (
        <ul className="mt-3 space-y-1.5">
          {d.tasks.map((t) => {
            const auto = isTaskDone(t, d.day, ctx, {});
            const checked = auto || !!manual[t.id];
            return (
              <li key={t.id} className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={auto}
                  onChange={() => togglePlanTask(t.id)}
                  aria-label={`Marcar: ${t.label}`}
                  className="mt-1 accent-accent"
                />
                <span className={`min-w-0 flex-1 ${checked ? 'text-[color:var(--muted)] line-through' : ''}`}>
                  <a href={t.href} className="hover:text-accent hover:underline">
                    {t.label}
                  </a>
                  {t.minutes > 0 && <span className="ml-2 text-xs text-[color:var(--muted)] no-underline">⏱ {formatDuration(t.minutes)}</span>}
                  {auto && <span className="ml-2 text-xs text-emerald-600 dark:text-emerald-400">automático</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

/** Day-by-day plan until the exam, generated from the termómetro and frozen until regenerated. */
export default function FinalPlan({ areas }: { areas: SidebarArea[] }) {
  const p = useStore(progress);
  const [today, setToday] = useState<string | null>(null);
  const [openDays, setOpenDays] = useState<Set<string>>(new Set());
  useEffect(() => {
    const t = dayKey(Date.now());
    setToday(t);
    setOpenDays(new Set([t]));
  }, []);
  if (!today) return <div className="panel h-64" aria-hidden="true" />;

  const plan = p.finalPlan;
  const fresh = (simDone: boolean) => buildPlan({ today, examDay: EXAM_START, sections: planSections(p, areas), simDone });
  const generate = () => setFinalPlan({ createdAt: Date.now(), days: fresh(false) });
  const regen = () => plan && setFinalPlan({ createdAt: Date.now(), days: regenerate(plan.days, fresh, today) });

  if (today >= EXAM_START) {
    return <p className="panel p-6 text-sm">El examen ya llegó. ¡Mucho éxito! 🍀</p>;
  }

  if (!plan) {
    return (
      <div className="panel p-6">
        <p className="font-display text-xl font-extrabold">Arma tu plan hasta el examen</p>
        <p className="mt-2 text-sm text-[color:var(--muted)]">
          Reparte los días que quedan (≈ 4–5 h diarias) entre tus subáreas según los puntos por ganar del termómetro: dos de foco
          por día, un simulacro completo 5 días antes con un día para corregirlo y un último día ligero. Se queda fijo para que
          puedas ir marcando; lo puedes regenerar cuando quieras.
        </p>
        <button
          type="button"
          onClick={generate}
          className="mt-4 rounded-lg bg-accent px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-accent/30 hover:brightness-110"
        >
          Generar mi plan
        </button>
      </div>
    );
  }

  const ctx: DoneContext = {
    results: p.results,
    lessonDone: p.lessonDone,
    fullSims: p.sims.filter((s) => s.mode === 'completo').map((s) => s.at),
  };
  const todayIdx = plan.days.findIndex((d) => d.day === today);
  const todayPlan = plan.days[todayIdx];
  const todayDone = todayPlan ? todayPlan.tasks.filter((t) => isTaskDone(t, today, ctx, p.planDone)).length : 0;
  const pastDays = plan.days.filter((d) => d.day < today);
  const metPast = pastDays.filter((d) => d.tasks.every((t) => isTaskDone(t, d.day, ctx, p.planDone))).length;
  const toggle = (day: string) =>
    setOpenDays((s) => {
      const n = new Set(s);
      if (n.has(day)) n.delete(day);
      else n.add(day);
      return n;
    });

  return (
    <section className="space-y-4" aria-labelledby="final-plan-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="final-plan-title" className="font-display text-2xl font-extrabold">
            Plan día por día
          </h2>
          <p className="mt-1 text-sm text-[color:var(--muted)]">
            {todayPlan
              ? `Día ${todayIdx + 1} de ${plan.days.length} · hoy: ${todayDone}/${todayPlan.tasks.length} tareas`
              : 'Hoy no está en tu plan: regenéralo para incluirlo.'}
            {pastDays.length > 0 && ` · días cumplidos: ${metPast}/${pastDays.length}`}
          </p>
        </div>
        <button
          type="button"
          onClick={regen}
          className="rounded-lg border border-[color:var(--line)] px-4 py-2 text-sm font-bold hover:border-accent"
          title="Recalcula de hoy en adelante con tu termómetro actual; los días pasados se conservan"
        >
          ↻ Regenerar desde hoy
        </button>
      </div>
      <p className="text-xs text-[color:var(--muted)]">
        Lecciones, prácticas de la sección (10+ preguntas ese día), exámenes y el simulacro se marcan solos; lo demás márcalo tú.
        Regenera si cambias de ritmo o tu termómetro se movió mucho.
      </p>

      <ol className="space-y-3">
        {plan.days.map((d, i) => (
          <DayCard
            key={d.day}
            d={d}
            index={i}
            today={today}
            ctx={ctx}
            manual={p.planDone}
            open={openDays.has(d.day)}
            onToggle={() => toggle(d.day)}
          />
        ))}
      </ol>
    </section>
  );
}
