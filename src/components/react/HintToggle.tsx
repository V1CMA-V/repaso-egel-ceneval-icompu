import { useId, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import RichText from './RichText';

interface Props {
  hint?: string;
  /** lesson id, e.g. "software/datos/02-complejidad-ordenamiento-busqueda" */
  lesson?: string;
  lessonTitle?: string;
  /** called when the help is actually used: the hint is opened or the lesson link is followed */
  onUse?: () => void;
  className?: string;
}

/** Practice-only help: a collapsible hint plus a link to the question's lesson (opens in a new tab). */
export default function HintToggle({ hint, lesson, lessonTitle, onUse, className = '' }: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  if (!hint && !lesson) return null;

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && hint) onUse?.();
  }

  return (
    <div className={`mt-3 ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold hover:border-accent hover:text-accent ${
          open ? 'border-accent text-accent' : 'border-[color:var(--line)] text-[color:var(--muted)]'
        }`}
      >
        <Lightbulb size={14} aria-hidden="true" />
        {open ? 'Ocultar pista' : 'Pista'}
      </button>
      <div id={panelId} hidden={!open} className="mt-2 rounded-lg border border-dashed border-accent/50 bg-accent/5 p-3 text-sm">
        {hint && (
          <p>
            <RichText>{hint}</RichText>
          </p>
        )}
        {lesson && (
          <a
            href={`/leccion/${lesson}`}
            target="_blank"
            rel="noopener"
            onClick={onUse}
            className={`inline-block text-xs font-semibold text-accent hover:underline ${hint ? 'mt-2' : ''}`}
          >
            {lessonTitle ? `Repasa: ${lessonTitle} →` : 'Repasa la lección →'}
            <span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        )}
      </div>
    </div>
  );
}
