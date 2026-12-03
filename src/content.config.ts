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

// One file per section: src/content/glossary/<area>-<section>.json (also read with fs by src/lib/rehype-glossary.ts).
export const glossaryTermSchema = z.object({
  /** slug, unique inside the file; used as the anchor in /glosario */
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  term: z.string().min(1),
  aliases: z.array(z.string().min(1)).optional(),
  definition: z.string().min(1),
  note: z.string().optional(),
  /** only mark it in lessons of its own section (common word elsewhere in the area, e.g. «malla», «marco») */
  scope: z.literal('section').optional(),
});

const glossary = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/glossary' }),
  schema: z.object({
    terms: z.array(glossaryTermSchema).refine((ts) => new Set(ts.map((t) => t.id)).size === ts.length, {
      message: 'Glossary term ids must be unique within a file',
    }),
  }),
});

export const collections = { lessons, questions, flashcards, glossary };
