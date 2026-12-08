import { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { progress } from '@/lib/progress';
import { isDue, isFromSim, type ErrorQuestion, type LessonTips } from '@/lib/errors';
import { loadBank, loadTips } from '@/lib/bank';
import {
  ALL_ERRORS,
  REVIEW_LESSON_AT,
  filterKey,
  matchesFilter,
  parseFilterKey,
  weakSections,
  weakTopics,
  type ErrorFilter,
  type WeakTopic,
} from '@/lib/topics';
import ErrorRetry from './ErrorRetry';
import ErrorTopics from './ErrorTopics';

type View = 'due' | 'sim' | 'all';

const ADVICE = [
  'Reintenta antes de mirar la respuesta: recordar fija más que releer.',
  'Si fallas varias del mismo tema, vuelve a la lección antes de seguir con preguntas.',
  'Compara tu opción con la correcta y anota en una frase la diferencia clave.',
  'Lee el enunciado completo y busca palabras trampa: NO, EXCEPTO, siempre, primero, mejor.',
  'Descarta primero la opción claramente falsa; en tres opciones eso ya es un 50 %.',
  'Un error sale de la tabla al acertarlo en dos días distintos, o antes si lo quitas con «Ya la domino».',
];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Tabla de errores: weak topics, today's reviews and every tracked miss with retry and tips. */
export default function Errors() {
  const p = useStore(progress);
  const [data, setData] = useState<{ questions: ErrorQuestion[]; tips: Record<string, LessonTips> } | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState<number | null>(null);
  const [view, setView] = useState<View>('due');
  const [filter, setFilter] = useState<ErrorFilter>(ALL_ERRORS);
  const [autoClear, setAutoClear] = useState(false);
  // the simulacro whose errors get flagged and listed first
  const lastSim = p.sims.length ? p.sims.reduce((a, b) => (b.at > a.at ? b : a)) : null;
  // The list is frozen per view: answering a question must not make it vanish before its explanation shows.
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(() => {
    setNow(Date.now());
    Promise.all([loadBank(), loadTips()])
      .then(([questions, tips]) => setData({ questions, tips }))
      .catch((e) => setError(String(e.message ?? e)));
  }, []);
  const questions = data?.questions;
  const tips = data?.tips ?? {};
  useEffect(() => {
    if (now === null || !questions) return;
    const { errors, sims } = progress.get();
    const sim = sims.length ? sims.reduce((a, b) => (b.at > a.at ? b : a)) : null;
    const fromSim = (id: string) => (sim && isFromSim(errors[id]!, sim) ? 1 : 0);
    setIds(
      questions
        .filter((q) => {
          const e = errors[q.id];
          if (!e) return false;
          if (view === 'sim') return !!sim && isFromSim(e, sim);
          return view === 'all' || isDue(e, now);
        })
        // the latest simulacro's errors first, then the most missed
        .sort((a, b) => fromSim(b.id) - fromSim(a.id) || errors[b.id]!.count - errors[a.id]!.count)
        .map((q) => q.id),
    );
  }, [now, view, questions]);
  const topics = useMemo(() => (questions ? weakTopics(questions, p.errors, tips, now ?? 0) : []), [questions, p.errors, tips, now]);

  if (error) return <p className="panel p-4 text-sm text-red-500">{error}</p>;
  if (now === null || !questions || ids === null) return <div className="panel h-48" aria-hidden="true" />;

  const tracked = questions.filter((q) => p.errors[q.id]);
  if (tracked.length === 0 && ids.length === 0) {
    return <p className="panel p-6 text-sm">Sin errores registrados. Los que falles en exámenes, práctica y simulacros aparecerán aquí.</p>;
  }

  const inFilter = (q: ErrorQuestion) => matchesFilter(q, filter, tips);
  const trackedF = tracked.filter(inFilter);
  const due = trackedF.filter((q) => isDue(p.errors[q.id]!, now));
  const isSimError = (q: ErrorQuestion) => {
    const e = p.errors[q.id];
    return !!lastSim && !!e && isFromSim(e, lastSim);
  };
  const simF = trackedF.filter(isSimError);
  const byId = new Map(questions.map((q) => [q.id, q]));
  const items = ids
    .map((id) => byId.get(id))
    .filter((q): q is ErrorQuestion => !!q)
    .filter(inFilter);

  function pick(f: ErrorFilter) {
    setFilter(f);
    // al elegir un tema, muestra todos sus errores (no solo los de hoy) para poder repasarlos juntos
    if (f.kind !== 'all') setView('all');
    requestAnimationFrame(() => document.getElementById('error-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  return (
    <div className="space-y-8">
      <ErrorTopics topics={topics} onPick={pick} />

      <details className="panel p-4">
        <summary className="cursor-pointer font-display font-bold">💡 Cómo no volver a fallar</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[color:var(--muted)]">
          {ADVICE.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </details>

      <section aria-labelledby="error-list" className="scroll-mt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="error-list" className="font-display text-2xl font-extrabold">
            Preguntas
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <TopicSelect topics={topics} value={filter} onChange={setFilter} />
            <div role="group" aria-label="Filtrar preguntas" className="flex gap-1">
              {(
                [
                  ['due', `Para hoy (${due.length})`],
                  ...(lastSim ? ([['sim', `Último simulacro (${simF.length})`]] as const) : []),
                  ['all', `Todas (${trackedF.length})`],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={`rounded-lg border px-3 py-1.5 font-bold ${view === v ? 'border-accent bg-accent text-white' : 'border-[color:var(--line)] hover:border-accent'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          {view === 'sim' && lastSim ? (
            <p className="text-[color:var(--muted)]">
              Errores del simulacro del{' '}
              <b>{new Date(lastSim.at).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</b>
              . Los errores de antes no aparecen aquí.
            </p>
          ) : (
            <span />
          )}
          <label className="flex cursor-pointer items-center gap-2 font-semibold">
            <input type="checkbox" checked={autoClear} onChange={(e) => setAutoClear(e.target.checked)} className="accent-[color:var(--accent)]" />
            Quitar de la tabla al acertar
          </label>
        </div>

        <FilterAdvice filter={filter} topics={topics} count={trackedF.length} onClear={() => setFilter(ALL_ERRORS)} />

        {items.length === 0 ? (
          <p className="panel p-6 text-sm">
            {view === 'sim'
              ? 'No quedan errores del último simulacro ✓. Los anteriores siguen en «Para hoy» y «Todas».'
              : filter.kind === 'all'
              ? 'Nada por repasar hoy ✓. Los errores vuelven a aparecer en su fecha de repaso; puedes verlos todos en «Todas».'
              : view === 'due'
                ? 'De este tema no tienes nada por repasar hoy ✓. Sus demás errores están en «Todas».'
                : 'No tienes errores en este tema.'}
          </p>
        ) : (
          <ul className="space-y-3">
            {items.map((q) => (
              <ErrorRetry
                key={q.id}
                question={q}
                tips={q.lesson ? tips[q.lesson] : undefined}
                autoClear={autoClear}
                fromSim={isSimError(q)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Lesson / section picker for the question list, grouped by section, with the number of missed questions. */
function TopicSelect({ topics, value, onChange }: { topics: WeakTopic[]; value: ErrorFilter; onChange: (f: ErrorFilter) => void }) {
  const sections = weakSections(topics);
  return (
    <label className="flex items-center gap-2">
      <span className="sr-only">Filtrar por lección</span>
      <select
        value={filterKey(value)}
        onChange={(e) => onChange(parseFilterKey(e.target.value))}
        className="panel max-w-[16rem] px-2 py-1.5 font-bold"
      >
        <option value="all">Todas las lecciones</option>
        {sections.map((s) => (
          <optgroup key={s.section} label={s.sectionTitle}>
            <option value={filterKey({ kind: 'section', section: s.section })}>
              Toda la sección ({s.questions})
            </option>
            {topics
              .filter((t) => t.section === s.section)
              .map((t) => (
                <option key={t.lesson} value={filterKey({ kind: 'lesson', lesson: t.lesson })}>
                  {t.title} ({t.questions})
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

/** What to study for the filtered topic: the whole lesson first when there are several misses. */
function FilterAdvice({ filter, topics, count, onClear }: { filter: ErrorFilter; topics: WeakTopic[]; count: number; onClear: () => void }) {
  if (filter.kind === 'all') return null;
  const lesson = filter.kind === 'lesson' ? topics.find((t) => t.lesson === filter.lesson) : undefined;
  const section = filter.kind === 'section' ? filter.section : lesson?.section;
  const title = lesson?.title ?? topics.find((t) => t.section === section)?.sectionTitle ?? section;
  const many = count >= REVIEW_LESSON_AT;

  return (
    <div className={`panel p-4 text-sm ${many ? 'border-amber-500/60' : ''}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p>
          <b>{plural(count, 'pregunta fallada', 'preguntas falladas')}</b> en <b>{title}</b>.{' '}
          {many
            ? filter.kind === 'lesson'
              ? 'Son varias: repasa la lección completa y después contéstalas aquí abajo.'
              : 'Son varias: repasa la hoja de la sección y las lecciones con más fallos, y después contéstalas aquí abajo.'
            : 'Contéstalas aquí abajo; si vuelves a fallar, repasa el tema.'}
        </p>
        <button type="button" onClick={onClear} className="text-xs text-accent hover:underline">
          Quitar filtro ✕
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {lesson && (
          <a href={`/leccion/${lesson.lesson}`} className="font-bold text-accent hover:underline">
            📖 Repasar la lección
          </a>
        )}
        {section && (
          <>
            <a href={`/repaso/${section}`} className="text-accent hover:underline">
              📝 Hoja de repaso
            </a>
            <a href={`/practica?section=${encodeURIComponent(section)}&errores=1`} className="text-accent hover:underline">
              🎯 Practicar la sección
            </a>
          </>
        )}
      </div>
    </div>
  );
}
