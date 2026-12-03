/** Languages a question's code snippet can be tagged with (source of truth for `codeLang` in content.config.ts). */
export const CODE_LANGS = ['pseudocodigo', 'python', 'java', 'c', 'cpp', 'sql', 'javascript', 'asm'] as const;
export type CodeLang = (typeof CODE_LANGS)[number];

export const CODE_LANG_LABELS: Record<CodeLang, string> = {
  pseudocodigo: 'Pseudocódigo',
  python: 'Python',
  java: 'Java',
  c: 'C',
  cpp: 'C++',
  sql: 'SQL',
  javascript: 'JavaScript',
  asm: 'Ensamblador',
};

/** Splits a snippet into lines (CRLF-safe), dropping trailing line breaks so no empty numbered line shows up. */
export function splitCodeLines(code: string): string[] {
  return code.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
}
