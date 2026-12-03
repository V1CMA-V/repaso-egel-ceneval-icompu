import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildEntries,
  buildMatcher,
  findFirstMatches,
  inflections,
  sectionKeyFromFileId,
  sectionKeyFromLessonPath,
  type GlossaryFile,
} from './glossary';
import rehypeGlossary from './rehype-glossary';

const files: GlossaryFile[] = [
  {
    fileId: 'hardware-control',
    terms: [
      { id: 'carga', term: 'carga', definition: 'Carga eléctrica (hardware).' },
      { id: 'actuador', term: 'actuador', definition: 'Dispositivo que actúa sobre el proceso.' },
    ],
  },
  {
    fileId: 'software-datos',
    terms: [
      { id: 'memoizacion', term: 'memoización', aliases: ['memoizar'], definition: 'Guardar resultados.', note: 'No es memorización.' },
      { id: 'arbol', term: 'árbol', definition: 'Estructura jerárquica.' },
      { id: 'arbol-binario', term: 'árbol binario', definition: 'Árbol con a lo más dos hijos.' },
      { id: 'pila', term: 'pila', definition: 'LIFO (datos).' },
      { id: 'arbol-b-mas', term: 'árbol B+', definition: 'Árbol B con datos en las hojas.' },
      { id: 'cpp', term: 'C++', definition: 'Lenguaje.' },
      { id: 'i2c', term: 'I²C', definition: 'Bus serie.' },
      { id: 'wifi', term: '802.11', definition: 'Wi-Fi.' },
      { id: 'tcp-ip', term: 'TCP/IP', definition: 'Pila de protocolos.' },
    ],
  },
  {
    fileId: 'software-so',
    terms: [
      { id: 'pila', term: 'pila', definition: 'Pila de llamadas (SO).' },
      { id: 'interrupcion', term: 'interrupción', definition: 'Señal al CPU.' },
      { id: 'marco', term: 'marco', definition: 'Bloque de memoria física.', scope: 'section' },
    ],
  },
];

const entries = buildEntries(files);
const run = (text: string, section = 'software/datos') => {
  const m = buildMatcher(entries, section)!;
  return findFirstMatches(text, m, new Set()).map((x) => ({ text: text.slice(x.start, x.end), anchor: x.entry.anchor }));
};

describe('glossary · rutas', () => {
  it('deduce la sección del archivo y de la lección', () => {
    expect(sectionKeyFromFileId('software-datos')).toBe('software/datos');
    expect(sectionKeyFromFileId('zz-fixture')).toBe('zz/fixture');
    expect(sectionKeyFromLessonPath('C:\\x\\src\\content\\lessons\\software\\datos\\03-a.mdx')).toBe('software/datos');
    expect(sectionKeyFromLessonPath('/x/src/content/lessons/redes/diseno/01.mdx')).toBe('redes/diseno');
    expect(sectionKeyFromLessonPath('/x/src/pages/index.md')).toBeUndefined();
  });
});

describe('glossary · anchors', () => {
  it('usa el id si es único y prefija el archivo si se repite', () => {
    const anchors = entries.map((e) => e.anchor);
    expect(anchors).toContain('memoizacion');
    expect(anchors).toContain('software-datos-pila');
    expect(anchors).toContain('software-so-pila');
    expect(new Set(anchors).size).toBe(anchors.length);
  });

  it('no depende del orden de los archivos', () => {
    expect(buildEntries([...files].reverse()).map((e) => e.anchor)).toEqual(entries.map((e) => e.anchor));
  });
});

describe('glossary · plurales', () => {
  it('agrega +s, +es y el plural sin tilde de -ón', () => {
    expect(inflections('Grafo')).toEqual(['grafo', 'grafos', 'grafoes']);
    expect(inflections('interrupción')).toContain('interrupciones');
    expect(inflections('árbol')).toContain('árboles');
    expect(inflections('árbol de expansión')).toContain('árboles de expansión');
    expect(inflections('árbol binario')).toContain('árboles binarios');
    expect(inflections('luz')).toContain('luces');
  });
});

describe('glossary · coincidencias', () => {
  it('marca solo la primera aparición de cada término (incluye alias)', () => {
    expect(run('Memoizar ayuda; la memoización evita recalcular. Memoización otra vez.')).toEqual([
      { text: 'Memoizar', anchor: 'memoizacion' },
    ]);
  });

  it('es insensible a mayúsculas y sensible a acentos', () => {
    expect(run('MEMOIZACIÓN')).toEqual([{ text: 'MEMOIZACIÓN', anchor: 'memoizacion' }]);
    expect(run('memoizacion sin tilde')).toEqual([]);
    expect(run('arbol sin tilde')).toEqual([]);
  });

  it('respeta límites de palabra Unicode', () => {
    expect(run('apilar, apiladas y pilaña')).toEqual([]);
    expect(run('subárbol')).toEqual([]);
    expect(run('la pila.', 'software/datos')).toEqual([{ text: 'pila', anchor: 'software-datos-pila' }]);
  });

  it('reconoce plurales simples', () => {
    expect(run('dos árboles')).toEqual([{ text: 'árboles', anchor: 'arbol' }]);
    expect(run('las interrupciones', 'software/so')).toEqual([{ text: 'interrupciones', anchor: 'interrupcion' }]);
  });

  it('prioriza la coincidencia más larga', () => {
    expect(run('Un árbol binario y luego un árbol.')).toEqual([
      { text: 'árbol binario', anchor: 'arbol-binario' },
      { text: 'árbol', anchor: 'arbol' },
    ]);
    expect(run('árboles  binarios')).toEqual([{ text: 'árboles  binarios', anchor: 'arbol-binario' }]);
  });

  it('aplica los términos de toda el área y prefiere los de la misma sección', () => {
    expect(run('pila', 'software/so')[0]!.anchor).toBe('software-so-pila');
    expect(run('pila', 'software/datos')[0]!.anchor).toBe('software-datos-pila');
    // otra sección de la misma área: determinista (orden de archivo)
    expect(run('pila', 'software/ingenieria')[0]!.anchor).toBe('software-datos-pila');
    expect(run('memoización e interrupción', 'software/so').map((x) => x.anchor)).toEqual(['memoizacion', 'interrupcion']);
    expect(run('el actuador', 'hardware/embebidos').map((x) => x.anchor)).toEqual(['actuador']);
  });

  it('nunca aplica términos de otra área', () => {
    expect(run('la carga del proyecto', 'software/ingenieria')).toEqual([]);
    expect(run('la carga', 'hardware/electronica').map((x) => x.anchor)).toEqual(['carga']);
    expect(buildMatcher(entries, 'redes/diseno')).toBeUndefined();
    expect(buildMatcher(entries, 'lenguaje/lectura')).toBeUndefined();
  });

  it('los términos con scope "section" solo aplican en su propia sección', () => {
    expect(run('un marco de página', 'software/so').map((x) => x.anchor)).toEqual(['marco']);
    expect(run('un marco en la pila', 'software/datos').map((x) => x.anchor)).toEqual(['software-datos-pila']);
  });

  it('comparte el estado entre nodos de texto', () => {
    const m = buildMatcher(entries, 'software/datos')!;
    const used = new Set<string>();
    expect(findFirstMatches('la pila', m, used)).toHaveLength(1);
    expect(findFirstMatches('otra pila', m, used)).toHaveLength(0);
  });

  it('maneja términos con símbolos (sin \\b): árbol B+, C++, I²C, 802.11, TCP/IP', () => {
    expect(run('Un árbol B+ indexa; un árbol B no.')).toEqual([{ text: 'árbol B+', anchor: 'arbol-b-mas' }, { text: 'árbol', anchor: 'arbol' }]);
    expect(run('Los árboles B+ son comunes.')).toEqual([{ text: 'árboles B+', anchor: 'arbol-b-mas' }]);
    expect(run('Programa en C++, usa I²C y 802.11 sobre TCP/IP.').map((x) => x.anchor)).toEqual(['cpp', 'i2c', 'wifi', 'tcp-ip']);
    expect(run('ABC++ x')).toEqual([]);
    expect(run('I²C2 y 802.110')).toEqual([]);
  });

  it('sin términos no hay matcher', () => {
    expect(buildMatcher([], 'software/datos')).toBeUndefined();
  });
});

// ---- plugin over a hand-made hast tree (dir points to a folder that does not exist → no terms) ----
describe('rehype-glossary', () => {
  it('no hace nada fuera de las lecciones ni sin datos', () => {
    const tree = { type: 'root', children: [{ type: 'element', tagName: 'p', children: [{ type: 'text', value: 'memoización' }] }] };
    const before = JSON.stringify(tree);
    rehypeGlossary({ dir: '/no/existe' })(tree as never, { path: '/x/src/content/lessons/software/datos/a.mdx' });
    rehypeGlossary({ dir: '/no/existe' })(tree as never, { path: '/x/src/pages/a.md' });
    expect(JSON.stringify(tree)).toBe(before);
  });

  it('marca la primera aparición válida y omite headings, tablas, code, enlaces y KaTeX', () => {
    const dir = mkdtempSync(join(tmpdir(), 'glossary-'));
    writeFileSync(join(dir, 'software-datos.json'), JSON.stringify({ terms: files.find((f) => f.fileId === 'software-datos')!.terms }));
    const t = (value: string) => ({ type: 'text', value });
    const e = (tagName: string, children: unknown[], properties: Record<string, unknown> = {}) => ({ type: 'element', tagName, properties, children });
    const tree = {
      type: 'root',
      children: [
        e('h2', [t('memoización')]),
        e('table', [e('tr', [e('td', [t('memoización')])])]),
        e('p', [e('code', [t('pila')]), e('a', [t('pila')], { href: '#' }), e('span', [t('pila')], { className: ['katex'] })]),
        {
          type: 'mdxJsxFlowElement',
          name: 'Callout',
          attributes: [{ type: 'mdxJsxAttribute', name: 'title', value: 'memoización' }],
          children: [e('p', [t('Con '), e('strong', [t('memoización')]), t(' y pila.')])],
        },
        e('p', [t('memoización y pila otra vez')]),
      ],
    };
    try {
      rehypeGlossary({ dir })(tree as never, { path: join('src', 'content', 'lessons', 'software', 'datos', 'a.mdx') });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    const html = JSON.stringify(tree);
    // only two cards: memoización and pila, both inside the Callout
    expect(html.match(/"gloss-term"/g)).toHaveLength(2);
    const callout = JSON.stringify(tree.children[3]);
    expect(callout).toContain('"href":"/glosario#memoizacion"');
    expect(callout).toContain('"href":"/glosario#pila"');
    expect(callout).toContain('"value":"memoización"');
    expect(JSON.stringify(tree.children.slice(0, 3))).not.toContain('gloss');
    expect(JSON.stringify(tree.children[4])).not.toContain('gloss');
  });
});
