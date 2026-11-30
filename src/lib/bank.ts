import { shuffle, type Question } from './scoring';
import type { LessonTips } from './errors';

export interface BankQuestion extends Question {
  area: string; // hardware | redes | software | lenguaje
  section: string; // "redes/seguridad"
  lesson?: string;
}

/** Fetches a static JSON generated at build time, cached per page (a failed load can be retried). */
function cachedJson<T>(url: string, what: string) {
  let cache: Promise<T> | null = null;
  return (): Promise<T> => {
    cache ??= fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`No se pudo cargar ${what} (${r.status})`);
        return r.json() as Promise<T>;
      })
      .catch((e) => {
        cache = null;
        throw e;
      });
    return cache;
  };
}

/** Loads the whole question bank (static /bank.json). */
export const loadBank = cachedJson<BankQuestion[]>('/bank.json', 'el banco de preguntas');

/** Loads the review callouts of every lesson (static /tips.json). */
export const loadTips = cachedJson<Record<string, LessonTips>>('/tips.json', 'los consejos de las lecciones');

export function sample<T>(arr: T[], n: number, rnd: () => number = Math.random): T[] {
  return shuffle(arr, rnd).slice(0, Math.max(0, Math.min(n, arr.length)));
}
