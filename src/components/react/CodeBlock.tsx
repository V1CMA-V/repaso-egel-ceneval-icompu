import { CODE_LANG_LABELS, splitCodeLines, type CodeLang } from '@/lib/code';

interface Props {
  code: string;
  lang?: CodeLang;
  /** spacing around the block (defaults to mt-3) */
  className?: string;
}

/** Code snippet of a question: optional language label, unselectable line numbers and horizontal scroll. */
export default function CodeBlock({ code, lang, className = 'mt-3' }: Props) {
  const lines = splitCodeLines(code);
  return (
    <div className={`${className} overflow-hidden rounded-lg border border-[color:var(--line)] bg-black/20 font-mono text-sm`}>
      {lang && (
        <div className="select-none border-b border-[color:var(--line)] px-3 py-1 text-xs uppercase tracking-widest text-[color:var(--muted)]">
          {CODE_LANG_LABELS[lang]}
        </div>
      )}
      <div className="flex">
        {/* one number per line, same line-height as the code so they stay aligned; excluded from copy.
            Only for real code (tagged with a language): untagged snippets are diagrams like trees or adjacency lists. */}
        {lang && (
          <div
            aria-hidden="true"
            className="shrink-0 select-none whitespace-pre border-r border-[color:var(--line)] py-3 pl-3 pr-2 text-right text-[color:var(--muted)] opacity-70"
          >
            {lines.map((_, i) => i + 1).join('\n')}
          </div>
        )}
        <pre className="min-w-0 flex-1 overflow-x-auto py-3 pl-3 pr-3">
          <code>{lines.join('\n')}</code>
        </pre>
      </div>
    </div>
  );
}
