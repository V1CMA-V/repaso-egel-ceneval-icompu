import { describe, expect, it } from 'vitest';
import { CODE_LANGS, CODE_LANG_LABELS, splitCodeLines } from './code';

describe('splitCodeLines', () => {
  it('separa por líneas y conserva la indentación', () => {
    expect(splitCodeLines('def f(x):\n    return x\n\nprint(f(1))')).toEqual(['def f(x):', '    return x', '', 'print(f(1))']);
  });

  it('quita los saltos de línea finales', () => {
    expect(splitCodeLines('a = 1\nb = 2\n')).toEqual(['a = 1', 'b = 2']);
    expect(splitCodeLines('a = 1\n\n')).toEqual(['a = 1']);
  });

  it('normaliza CRLF', () => {
    expect(splitCodeLines('int x;\r\nx++;\r\n')).toEqual(['int x;', 'x++;']);
  });

  it('una sola línea sin salto', () => {
    expect(splitCodeLines('SELECT 1;')).toEqual(['SELECT 1;']);
  });
});

describe('CODE_LANG_LABELS', () => {
  it('tiene nombre legible para cada lenguaje', () => {
    for (const lang of CODE_LANGS) expect(CODE_LANG_LABELS[lang]).toBeTruthy();
    expect(CODE_LANG_LABELS.cpp).toBe('C++');
    expect(CODE_LANG_LABELS.asm).toBe('Ensamblador');
  });
});
