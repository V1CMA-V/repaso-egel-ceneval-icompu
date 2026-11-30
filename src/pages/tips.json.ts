import type { APIRoute } from 'astro';
import { getLessonTips } from '@/lib/content';

/** "Importante recordar" y "Errores comunes" de cada lección, para la Tabla de errores (se genera en el build). */
export const GET: APIRoute = async () =>
  new Response(JSON.stringify(await getLessonTips()), { headers: { 'Content-Type': 'application/json' } });
