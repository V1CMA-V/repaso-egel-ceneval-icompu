import { useState } from 'react';
import { useStore } from '@nanostores/react';
import { clearError, progress, retryError, setErrorCause } from '@/lib/progress';
import { ERROR_CAUSES, isDue, type ErrorCause, type ErrorQuestion, type ErrorRecord, type LessonTips } from '@/lib/errors';
import CodeBlock from './CodeBlock';
import HintToggle from './HintToggle';
import RichText from './RichText';

const LETTERS = ['A', 'B', 'C'];
const MAX_TIPS = 3;

const CAUSE_ADVICE: Record<ErrorCause, string> = {
  'no-sabia': 'Repasa la lección completa antes de reintentar.',
  confundi: 'Compara la opción que elegiste con la correcta: anota la diferencia clave.',
  'lei-mal': 'Subraya mentalmente palabras como NO, EXCEPTO, siempre, primero.',
};

/** State of one retry: what was picked plus snapshots taken before answering (the record may be cleared). */
interface Attempt {
  chosen: number;
  question: ErrorQuestion;
  before: ErrorRecord | undefined;
  /** answered with the hint (or lesson link) used: a correct answer then does not count */
  hinted: boolean;
}

function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
}

function TipList({ title, items }: { title: string; items: string[] }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  const shown = all ? items : items.slice(0, MAX_TIPS);
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold uppercase tracking-widest text-[color:var(--muted)]">{title}</p>
      <div className="mt-2 space-y-2">
        {shown.map((html, i) => (
          <div
            key={i}
            className="prose prose-sm dark:prose-invert max-w-none rounded-lg border border-[color:var(--line)] p-3"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ))}
      </div>
      {items.length > MAX_TIPS && (
        <button className="mt-2 text-xs font-semibold text-accent hover:underline" onClick={() => setAll((v) => !v)}>
          {all ? 'Ver menos' : `Ver todos (${items.length})`}
        </button>
      )}
    </div>
  );
}

export default function ErrorRetry({
  question,
  tips,
  autoClear = false,
  fromSim = false,
}: {
  question: ErrorQuestion;
  tips?: LessonTips;
  /** a correct answer without hint takes the question out of the table at once */
  autoClear?: boolean;
  /** missed in the latest simulacro */
  fromSim?: boolean;
}) {
  const p = useStore(progress);
  const rec = p.errors[question.id];
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [hintUsed, setHintUsed] = useState(false);

  // after a correct answer the record may be gone: fall back to the snapshot
  const shownRec = rec ?? attempt?.before;
  if (!shownRec) return null;

  const q = attempt?.question ?? question;
  const panelId = `err-${q.id}`;

  function pick(idx: number) {
    if (attempt) return;
    const before = progress.get().errors[q.id];
    setAttempt({ chosen: idx, question: q, before, hinted: hintUsed });
    retryError(q.id, idx, idx === q.answer, hintUsed);
    if (autoClear && idx === q.answer && !hintUsed) clearError(q.id);
  }

  function retry() {
    setAttempt(null);
    setHintUsed(false);
  }

  const correct = attempt ? attempt.chosen === q.answer : false;
  const cleared = !!attempt && !rec;
  const prevPicks = [...new Set(attempt?.before?.picks ?? [])].map((i) => LETTERS[i]).filter(Boolean);
  const due = isDue(shownRec, Date.now());

  return (
    <li className="panel p-4">
      <button
        className="w-full text-left"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="mr-2 rounded bg-red-500/20 px-2 py-0.5 text-xs">×{shownRec.count}</span>
        <span className="font-display font-semibold"><RichText>{q.text}</RichText></span>
        <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[color:var(--muted)]">
          {fromSim && (
            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
              📝 Último simulacro
            </span>
          )}
          {tips && <span>{tips.sectionTitle}</span>}
          {shownRec.cause && (
            <span className="rounded-full border border-[color:var(--line)] px-2 py-0.5">{ERROR_CAUSES[shownRec.cause]}</span>
          )}
          {shownRec.hinted && (
            <span className="rounded-full border border-[color:var(--line)] px-2 py-0.5">💡 Acertada con pista</span>
          )}
          <span className={due ? 'font-semibold text-accent' : ''}>
            {due ? 'Repaso pendiente' : `Próximo repaso: ${formatDate(shownRec.due!)}`}
          </span>
        </span>
      </button>

      {open && (
        <div id={panelId} className="mt-3 text-sm">
          {q.passage && (
            <blockquote className="mb-2 whitespace-pre-line border-l-4 border-accent pl-3 text-[color:var(--muted)]">
              <RichText>{q.passage}</RichText>
            </blockquote>
          )}
          {q.code && (
            <CodeBlock code={q.code} lang={q.codeLang} className="mb-2" />
          )}
          {!attempt && (
            <HintToggle hint={q.hint} lesson={q.lesson} lessonTitle={tips?.title} onUse={() => setHintUsed(true)} />
          )}

          <div className="mt-3 space-y-2">
            {q.options.map((opt, oi) => {
              const isRight = !!attempt && oi === q.answer;
              const isWrongPick = !!attempt && attempt.chosen === oi && oi !== q.answer;
              return (
                <button
                  key={oi}
                  type="button"
                  disabled={!!attempt}
                  onClick={() => pick(oi)}
                  className={`flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left text-sm ${
                    attempt ? 'cursor-default' : 'cursor-pointer hover:bg-accent/10'
                  } ${attempt?.chosen === oi ? 'bg-accent/10' : ''} ${isRight ? 'ring-1 ring-emerald-500' : ''} ${
                    isWrongPick ? 'ring-1 ring-red-500' : ''
                  }`}
                >
                  <span>
                    <b className="mr-1 text-accent">{LETTERS[oi]})</b>
                    <RichText>{opt}</RichText>
                  </span>
                </button>
              );
            })}
          </div>

          {attempt && (
            <>
              <div
                role="status"
                className={`mt-3 rounded-lg border p-3 ${
                  correct ? 'border-emerald-500/60' : 'border-red-500/60'
                } bg-[color:var(--line)]/40`}
              >
                <p
                  className={`font-semibold ${
                    correct ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {correct ? 'Correcta.' : 'Incorrecta.'} Respuesta: {LETTERS[q.answer]}.
                  {cleared && ' ¡Quitada de la tabla!'}
                </p>
                {correct && attempt.hinted && (
                  <p className="mt-1 text-xs text-[color:var(--muted)]">
                    💡 Correcto, pero con pista: no cuenta para sacarla de la tabla. Reinténtala sin pista en tu próximo repaso.
                  </p>
                )}
                {correct && rec && (
                  <button
                    type="button"
                    onClick={() => clearError(q.id)}
                    className="mt-2 rounded-lg border border-emerald-500/60 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                  >
                    ✓ Ya la domino: quitar de la tabla
                  </button>
                )}
                <p className="mt-1"><RichText>{q.explanation}</RichText></p>
                {prevPicks.length > 0 && (
                  <p className="mt-2 text-xs text-[color:var(--muted)]">Antes elegiste: {prevPicks.join(', ')}</p>
                )}
              </div>

              {rec && (
                <div className="mt-3">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[color:var(--muted)]">¿Por qué fallaste?</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(Object.keys(ERROR_CAUSES) as ErrorCause[]).map((c) => {
                      const active = rec.cause === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setErrorCause(q.id, active ? null : c)}
                          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                            active ? 'border-accent bg-accent text-white' : 'border-[color:var(--line)] hover:bg-accent/10'
                          }`}
                        >
                          {ERROR_CAUSES[c]}
                        </button>
                      );
                    })}
                  </div>
                  {rec.cause && <p className="mt-2 text-xs text-[color:var(--muted)]">💡 {CAUSE_ADVICE[rec.cause]}</p>}
                </div>
              )}

              {tips && (
                <div className="mt-4 rounded-lg border border-[color:var(--line)] p-3">
                  <p className="font-display font-semibold">Cómo no volver a fallar</p>
                  <TipList title="🚫 Errores comunes" items={tips.error} />
                  <TipList title="⚠️ Importante recordar" items={tips.importante} />
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
                    <a className="text-accent hover:underline" href={`/leccion/${tips.id}`}>📖 Ir a la lección: {tips.title}</a>
                    <a className="text-accent hover:underline" href={`/repaso/${tips.section}`}>📝 Hoja de repaso de {tips.sectionTitle}</a>
                    <a
                      className="text-accent hover:underline"
                      href={`/practica?section=${encodeURIComponent(tips.section)}&errores=1`}
                    >
                      🎯 Practicar este tema
                    </a>
                  </div>
                </div>
              )}

              {!cleared && (
                <button
                  type="button"
                  onClick={retry}
                  className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white"
                >
                  Reintentar
                </button>
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
}
