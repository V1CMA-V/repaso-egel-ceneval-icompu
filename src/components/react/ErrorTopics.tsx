import { useState } from 'react';
import { ERROR_CAUSES } from '@/lib/errors';
import { REVIEW_LESSON_AT, dominantCause, weakSections, type ErrorFilter, type WeakTopic } from '@/lib/topics';

const TOP_LESSONS = 5;
const TOP_SECTIONS = 4;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Tus temas débiles": the Tabla de errores grouped by lesson and section, with links to study each one. */
export default function ErrorTopics({ topics, onPick }: { topics: WeakTopic[]; onPick: (f: ErrorFilter) => void }) {
  const [all, setAll] = useState(false);
  const sections = weakSections(topics);

  if (topics.length === 0) return null;

  const totalMisses = topics.reduce((n, t) => n + t.misses, 0);
  const weakest = topics[0]!;
  const share = Math.round((weakest.misses / totalMisses) * 100);
  const shown = all ? topics : topics.slice(0, TOP_LESSONS);

  return (
    <section className="panel space-y-4 p-5" aria-labelledby="error-topics">
      <div>
        <h2 id="error-topics" className="font-display text-xl font-extrabold">
          Tus temas débiles
        </h2>
        <p className="mt-1 text-sm text-[color:var(--muted)]">
          Empieza por <strong className="text-accent">{weakest.title}</strong>: concentra el {share} % de tus fallos.
        </p>
      </div>

      <ul className="flex flex-wrap gap-2" aria-label="Secciones con más fallos">
        {sections.slice(0, TOP_SECTIONS).map((s) => (
          <li key={s.section}>
            <button
              type="button"
              onClick={() => onPick({ kind: 'section', section: s.section })}
              title={`Ver los errores de ${s.sectionTitle}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-bold hover:border-accent"
            >
              {s.sectionTitle}
              <span className="text-accent">×{s.misses}</span>
            </button>
          </li>
        ))}
      </ul>

      <ol className="space-y-3">
        {shown.map((t) => {
          const cause = dominantCause(t.causes);
          const many = t.questions >= REVIEW_LESSON_AT;
          return (
            <li key={t.lesson} className={`rounded-xl border p-4 ${many ? 'border-amber-500/60' : 'border-[color:var(--line)]'}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{t.title}</p>
                  <p className="text-xs text-[color:var(--muted)]">{t.sectionTitle}</p>
                </div>
                <p className="text-sm">
                  <span className="font-display text-lg font-extrabold text-accent">×{t.misses}</span>{' '}
                  <span className="text-[color:var(--muted)]">en {plural(t.questions, 'pregunta', 'preguntas')}</span>
                </p>
              </div>
              <p className="mt-1 text-xs text-[color:var(--muted)]">
                {t.due > 0 ? `${t.due} por repasar hoy` : 'Nada por repasar hoy'}
                {cause && <> · Causa más común: {ERROR_CAUSES[cause]}</>}
                {many && <> · <span className="font-bold text-amber-600 dark:text-amber-400">conviene repasar la lección completa</span></>}
              </p>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <button type="button" onClick={() => onPick({ kind: 'lesson', lesson: t.lesson })} className="font-bold text-accent hover:underline">
                  ❌ Ver mis errores ({t.questions})
                </button>
                <a href={`/leccion/${t.lesson}`} className="text-accent hover:underline">
                  📖 Lección
                </a>
                <a href={`/repaso/${t.section}`} className="text-accent hover:underline">
                  📝 Hoja de repaso
                </a>
                <a href={`/practica?section=${encodeURIComponent(t.section)}&errores=1`} className="text-accent hover:underline">
                  🎯 Practicar
                </a>
              </div>
            </li>
          );
        })}
      </ol>

      {topics.length > TOP_LESSONS && (
        <button onClick={() => setAll((v) => !v)} className="text-sm text-accent hover:underline">
          {all ? 'Ver menos' : `Ver todos (${topics.length})`}
        </button>
      )}
    </section>
  );
}
