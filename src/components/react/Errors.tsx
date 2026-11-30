import { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { progress } from '@/lib/progress';
import { isDue, type ErrorQuestion, type LessonTips } from '@/lib/errors';
import { loadBank, loadTips } from '@/lib/bank';
import ErrorRetry from './ErrorRetry';
import ErrorTopics from './ErrorTopics';

type View = 'due' | 'all';

const ADVICE = [
  'Reintenta antes de mirar la respuesta: recordar fija más que releer.',
  'Si fallas varias del mismo tema, vuelve a la lección antes de seguir con preguntas.',
  'Compara tu opción con la correcta y anota en una frase la diferencia clave.',
  'Lee el enunciado completo y busca palabras trampa: NO, EXCEPTO, siempre, primero, mejor.',
  'Descarta primero la opción claramente falsa; en tres opciones eso ya es un 50 %.',
  'Un error sale de la tabla al acertarlo en dos días distintos: vuelve mañana.',
];

/** Tabla de errores: weak topics, today's reviews and every tracked miss with retry and tips. */
export default function Errors() {
  const p = useStore(progress);
  const [data, setData] = useState<{ questions: ErrorQuestion[]; tips: Record<string, LessonTips> } | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState<number | null>(null);
  const [view, setView] = useState<View>('due');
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
    const errors = progress.get().errors;
    setIds(
      questions
        .filter((q) => errors[q.id] && (view === 'all' || isDue(errors[q.id]!, now)))
        .sort((a, b) => errors[b.id]!.count - errors[a.id]!.count)
        .map((q) => q.id),
    );
  }, [now, view, questions]);
  if (error) return <p className="panel p-4 text-sm text-red-500">{error}</p>;
  if (now === null || !questions || ids === null) return <div className="panel h-48" aria-hidden="true" />;

  const tracked = questions.filter((q) => p.errors[q.id]);
  if (tracked.length === 0 && ids.length === 0) {
    return <p className="panel p-6 text-sm">Sin errores registrados. Los que falles en exámenes, práctica y simulacros aparecerán aquí.</p>;
  }

  const due = tracked.filter((q) => isDue(p.errors[q.id]!, now));
  const byId = new Map(questions.map((q) => [q.id, q]));
  const items = ids.map((id) => byId.get(id)).filter((q): q is ErrorQuestion => !!q);

  return (
    <div className="space-y-8">
      <ErrorTopics questions={questions} tips={tips} />

      <details className="panel p-4">
        <summary className="cursor-pointer font-display font-bold">💡 Cómo no volver a fallar</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[color:var(--muted)]">
          {ADVICE.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </details>

      <section aria-labelledby="error-list" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="error-list" className="font-display text-2xl font-extrabold">
            Preguntas
          </h2>
          <div role="group" aria-label="Filtrar preguntas" className="flex gap-1 text-sm">
            {(
              [
                ['due', `Para hoy (${due.length})`],
                ['all', `Todas (${tracked.length})`],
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

        {items.length === 0 ? (
          <p className="panel p-6 text-sm">
            Nada por repasar hoy ✓. Los errores vuelven a aparecer en su fecha de repaso; puedes verlos todos en «Todas».
          </p>
        ) : (
          <ul className="space-y-3">
            {items.map((q) => (
              <ErrorRetry key={q.id} question={q} tips={q.lesson ? tips[q.lesson] : undefined} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
