// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { fileURLToPath } from 'node:url';
import rehypeGlossary from './src/lib/rehype-glossary.ts';

export default defineConfig({
  integrations: [mdx(), react()],
  // With <ClientRouter /> every link is prefetched; hover is the default strategy, made explicit here.
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  markdown: {
    remarkPlugins: [remarkMath],
    // Glossary runs after KaTeX so rendered math (.katex) is skipped; MDX inherits these plugins (extendMarkdownConfig).
    rehypePlugins: [rehypeKatex, [rehypeGlossary, { dir: fileURLToPath(new URL('./src/content/glossary', import.meta.url)) }]],
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark-dimmed' } },
  },
  vite: { plugins: [tailwindcss()] },
});
