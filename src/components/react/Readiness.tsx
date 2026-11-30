import { useStore } from '@nanostores/react';
import { progress } from '@/lib/progress';
import {
  CONFIDENCE_LABEL,
  TARGET,
  examEstimate,
  priorities,
  readiness,
  type PartEstimate,
  type SectionReadiness,
} from '@/lib/readiness';

const pct = (x: number) => `${Math.round(x * 100)} %`;
const one = (n: number) => (Math.round(n * 10) / 10).toString().replace('.', ',');

const barColor = (acc: number) => (acc >= 0.8 ? 'bg-emerald-500' : acc >= 0.6 ? 'bg-amber-500' : 'bg-red-500');
const levelColor = (index: number | null) =>
  index === null ? '' : index >= 1000 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500';

function PartCard({ title, part, reactivos }: { title: string; part: PartEstimate; reactivos: number }) {
  return (
    <div className="panel p-4">
      <p className="text-xs font-bold uppercase tracking-widest text-[color:var(--muted)]">
        {title} · {reactivos} reactivos
      </p>
      {part.index === null ? (
        <>
          <p className="font-display mt-1 text-3xl font-extrabold text-[color:var(--muted)]">—</p>
          <p className="mt-1 text-xs text-[color:var(--muted)]">Sin datos: haz un examen de sección o práctica.</p>
        </>
      ) : (
        <>
          <p className="font-display mt-1 text-3xl font-extrabold">
            <span className={levelColor(part.index)}>≈ {part.index}</span>
          </p>
          <p className={`text-sm font-bold ${levelColor(part.index)}`}>{part.level}</p>
          <p className="mt-1 text-xs text-[color:var(--muted)]">
            {pct(part.ratio!)} de aciertos · datos del {pct(part.coverage)} de los reactivos
            {part.preliminary && ' · preliminar'}
          </p>
        </>
      )}
    </div>
  );
}

function Links({ r }: { r: SectionReadiness }) {
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-bold text-accent">
      <a href={`/practica?section=${encodeURIComponent(r.key)}`} className="hover:underline">
        🎯 Practicar
      </a>
      <a href={`/examen/${r.key}`} className="hover:underline">
        📋 Examen
      </a>
      <a href={`/repaso/${r.key}`} className="hover:underline">
        📝 Hoja
      </a>
    </span>
  );
}

/** "¿Voy a aprobar?": estimated accuracy per subárea weighted by its reactivos, and where the points are. */
export default function Readiness({ compact = false }: { compact?: boolean }) {
  const p = useStore(progress);
  const rows = readiness(p.results, p.exams);
  const est = examEstimate(rows);
  const ranked = priorities(rows);
  const top = ranked.find((r) => r.acc !== null && r.pointsToGain >= 0.5);
  const missing = ranked.filter((r) => r.acc === null);
  const discReactivos = rows.filter((r) => r.area !== 'lenguaje').reduce((n, r) => n + r.reactivos, 0);
  const lengReactivos = rows.filter((r) => r.area === 'lenguaje').reduce((n, r) => n + r.reactivos, 0);

  return (
    <section className="space-y-4" aria-labelledby="readiness-title">
      <div>
        <h2 id="readiness-title" className="font-display text-2xl font-extrabold">
          ¿Voy a aprobar?
        </h2>
        <p className="mt-1 text-sm text-[color:var(--muted)]">
          Estimación con tus últimas ~30 respuestas de cada subárea (exámenes de sección, práctica y simulacros), ponderada por
          sus reactivos en el examen. Es aproximada: úsala para decidir qué estudiar.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <PartCard title="Disciplinar" part={est.disciplinar} reactivos={discReactivos} />
        <PartCard title="Lenguaje y Comunicación" part={est.lenguaje} reactivos={lengReactivos} />
        <div className="panel p-4">
          <p className="text-xs font-bold uppercase tracking-widest text-[color:var(--muted)]">Resultado global</p>
          <p
            className={`font-display mt-1 text-2xl font-extrabold ${
              est.passing === null ? 'text-[color:var(--muted)]' : est.passing ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
            }`}
          >
            {est.passing === null ? '—' : est.passing ? 'Vas aprobando' : 'Aún no'}
            {est.passing !== null && est.disciplinar.preliminary && <span className="text-sm font-bold"> (preliminar)</span>}
          </p>
          <p className="mt-1 text-xs text-[color:var(--muted)]">
            {est.disciplinar.preliminary && est.passing !== null
              ? `Solo hay datos del ${pct(est.disciplinar.coverage)} de Disciplinar: puede cambiar mucho. `
              : ''}
            El global exige al menos Satisfactorio (1000) en Disciplinar.
          </p>
        </div>
      </div>

      <p className="text-sm font-semibold">
        {missing.length > 0
          ? `Te faltan datos de ${missing.length} ${missing.length === 1 ? 'subárea' : 'subáreas'} (${missing
              .map((r) => r.code)
              .join(', ')}): haz su examen de sección para saber dónde estás.`
          : top
            ? `Tu mayor ganancia está en ${top.code} ${top.title} (${top.reactivos} reactivos): ≈ ${one(top.pointsToGain)} puntos por ganar.`
            : '¡Vas por encima del objetivo en todas las subáreas! Mantén con simulacros y tu Tabla de errores.'}
      </p>

      {compact ? (
        <ol className="grid gap-2 sm:grid-cols-3">
          {ranked.slice(0, 3).map((r) => (
            <li key={r.key} className="panel p-3 text-sm">
              <p className="font-bold">
                {r.code} {r.title}
              </p>
              <p className="text-xs text-[color:var(--muted)]">
                {r.acc === null ? 'sin datos' : `${pct(r.acc)} · ≈ ${one(r.pointsToGain)} puntos por ganar`}
              </p>
              <div className="mt-1">
                <Links r={r} />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-widest text-[color:var(--muted)]">
              <tr>
                <th className="p-3">Subárea</th>
                <th className="p-3">Reactivos</th>
                <th className="p-3">Aciertos</th>
                <th className="p-3">Puntos por ganar</th>
                <th className="p-3">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((r) => (
                <tr key={r.key} className="border-t border-[color:var(--line)] align-top">
                  <td className="p-3">
                    <span className="mr-1 text-accent">{r.code}</span>
                    <span className="font-semibold">{r.title}</span>
                  </td>
                  <td className="p-3">{r.reactivos}</td>
                  <td className="min-w-40 p-3">
                    {r.acc === null ? (
                      <span className="text-[color:var(--muted)]">sin datos</span>
                    ) : (
                      <>
                        <span className="flex items-center gap-2">
                          <span className="h-1.5 w-24 overflow-hidden rounded-full bg-[color:var(--line)]">
                            <span className={`block h-full rounded-full ${barColor(r.acc)}`} style={{ width: pct(r.acc).replace(' ', '') }} />
                          </span>
                          <b>{pct(r.acc)}</b>
                        </span>
                        <span className="text-xs text-[color:var(--muted)]">
                          {r.fromExam ? 'mejor examen de sección' : `${r.n} preguntas · ${CONFIDENCE_LABEL[r.confidence]}`}
                        </span>
                      </>
                    )}
                  </td>
                  <td className="p-3">{r.acc === null ? '—' : r.pointsToGain < 0.5 ? '✓ dominada' : `≈ ${one(r.pointsToGain)}`}</td>
                  <td className="p-3">
                    <Links r={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!compact && (
        <p className="text-xs text-[color:var(--muted)]">
          Puntos por ganar = reactivos × (objetivo {pct(TARGET)} − tus aciertos). El índice se estima de forma lineal (700–1300) a
          partir del % de aciertos; el real lo calcula CENEVAL. Las rondas de «solo mis errores» y los reintentos de la Tabla de
          errores no cuentan, porque son preguntas difíciles a propósito.
        </p>
      )}
    </section>
  );
}
