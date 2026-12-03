import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { CODE_LANGS } from './lib/code';

const lessons = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/lessons' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    order: z.number(),
    readMinutes: z.number().default(5),
    examWeight: z.string().optional(),
  }),
});

export const questionSchema = z.object({
  id: z.string(),
  lesson: z.string().optional(),
  text: z.string(),
  /** reading passage shown above the question (comprensión lectora) */
  passage: z.string().optional(),
  code: z.string().optional(),
  /** language of `code`, shown as a label above the snippet */
  codeLang: z.enum(CODE_LANGS).optional(),
  // el examen real usa reactivos de opción múltiple con tres opciones (guía EGEL Plus ICOMPU)
  options: z.array(z.string()).length(3),
  answer: z.number().int().min(0).max(2),
  /** pista: a qué fijarse, sin revelar la respuesta */
  hint: z.string().optional(),
  explanation: z.string(),
  difficulty: z.enum(['facil', 'media', 'dificil']).default('media'),
});

const questions = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/questions' }),
  schema: z.object({ questions: z.array(questionSchema) }),
});

const flashcards = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/flashcards' }),
  schema: z.object({
    cards: z.array(z.object({ id: z.string(), front: z.string(), back: z.string() })),
  }),
});

export const collections = { lessons, questions, flashcards };
