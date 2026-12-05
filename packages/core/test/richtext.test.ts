// Rich text: reading and writing compact Markdown (escapes, round trips) and editing it as data.

import { describe, expect, test } from 'vitest';
import type { Document } from '../src/model';
import {
  autoFormat,
  backspaceAtStart,
  breakLine,
  insertText,
  markIn,
  setBlockKind,
  setMark,
  toggleCheck,
  wholeRange,
} from '../src/richtext/edit';
import { HIGHLIGHT_YELLOW, HIGHLIGHTS } from '../src/richtext/highlights';
import { normalizeLink, pageOfLink } from '../src/richtext/links';
import { escapeMarkdown, parseRichText, serializeRichText } from '../src/richtext/markdown';
import type { RichText } from '../src/richtext/model';
import { example } from './fixtures';

const roundTrip = (md: string) => serializeRichText(parseRichText(md));
const at = (block: number, offset: number) => ({ block, offset });
const range = (a: [number, number], b: [number, number]) => ({
  start: at(...a),
  end: at(...b),
});

describe('reading compact Markdown', () => {
  test('the spec example', () => {
    const md = [
      '# Rencana minggu ini',
      '## Target',
      'Selesaikan ==**demo canvas**== dan <mark style="background:#ffc2d4">review</mark> catatan',
      '• kopi',
      '1. bangun',
      '☐ telepon ibu',
      '[docs](https://devella.app/)',
    ].join('\n');
    const text = parseRichText(md);
    expect(text.map((b) => b.kind)).toEqual([
      'heading',
      'heading',
      'paragraph',
      'bullet',
      'number',
      'check',
      'paragraph',
    ]);
    expect(text[0]).toEqual({ kind: 'heading', level: 1, runs: [{ text: 'Rencana minggu ini' }] });
    expect(text[1]?.level).toBe(2);
    expect(text[2]?.runs).toEqual([
      { text: 'Selesaikan ' },
      { bold: true, highlight: HIGHLIGHT_YELLOW, text: 'demo canvas' },
      { text: ' dan ' },
      { highlight: '#ffc2d4', text: 'review' },
      { text: ' catatan' },
    ]);
    expect(text[5]).toEqual({ kind: 'check', checked: false, runs: [{ text: 'telepon ibu' }] });
    expect(text[6]?.runs).toEqual([{ link: 'https://devella.app/', text: 'docs' }]);
    expect(roundTrip(md)).toBe(md);
  });

  test('marks in any order, underline and nested marks', () => {
    expect(parseRichText('**<u>a</u>** <u>**b**</u>')[0]?.runs).toEqual([
      { bold: true, underline: true, text: 'a' },
      { text: ' ' },
      { bold: true, underline: true, text: 'b' },
    ]);
    // Written in the canonical order: link, highlight, bold, underline.
    expect(roundTrip('<u>**==[x](https://a.b/)==**</u>')).toBe('[==**<u>x</u>**==](https://a.b/)');
  });

  test('markers that do not pair up stay text', () => {
    expect(parseRichText('a ** b')[0]?.runs).toEqual([{ text: 'a ** b' }]);
    expect(parseRichText('**a** **b')[0]?.runs).toEqual([
      { bold: true, text: 'a' },
      { text: ' **b' },
    ]);
    expect(parseRichText('x </u> <u>y')[0]?.runs).toEqual([{ text: 'x </u> <u>y' }]);
    expect(parseRichText('a [b] c (d)')[0]?.runs).toEqual([{ text: 'a [b] c (d)' }]);
    expect(parseRichText('[a [b](u)')[0]?.runs).toEqual([
      { text: '[a ' },
      { link: 'u', text: 'b' },
    ]);
  });

  test('escapes', () => {
    expect(parseRichText('\\*\\*not bold\\*\\* \\[x\\] \\=\\= \\<u> \\\\')[0]?.runs).toEqual([
      { text: '**not bold** [x] == <u> \\' },
    ]);
    // A plain line that starts like a list item or heading.
    for (const line of ['• no', '1. no', '☐ no', '☑ no', '# no', '#### no']) {
      const text = parseRichText(`\\${line}`);
      expect(text[0]).toEqual({ kind: 'paragraph', runs: [{ text: line }] });
      expect(serializeRichText(text)).toBe(`\\${line}`);
    }
  });

  test('old text with list lines reads as lists; numbers are written again from 1', () => {
    expect(roundTrip('3. a\n7. b\nc\n5. d')).toBe('1. a\n2. b\nc\n1. d');
    expect(roundTrip('•x\n☑done')).toBe('• x\n☑ done');
  });

  test('page links keep spaces and brackets', () => {
    const text: RichText = [{ kind: 'paragraph', runs: [{ text: 'go', link: '#Page (two) 2' }] }];
    const md = serializeRichText(text);
    expect(md).toBe('[go](#Page%20%28two%29%202)');
    expect(parseRichText(md)).toEqual(text);
  });

  test('any text round-trips through escapes', () => {
    const samples = [
      'plain',
      '**',
      'a*b=c[d]e<u>f</u>g\\h',
      '<mark>x</mark>',
      '==',
      '# not a heading',
      '1. not a list',
      '• dot',
      '☐ box',
      '\\# backslash',
      '',
    ];
    for (const s of samples) {
      const text: RichText = [{ kind: 'paragraph', runs: s ? [{ text: s }] : [] }];
      expect(parseRichText(serializeRichText(text))).toEqual(text);
    }
    expect(escapeMarkdown('a*b')).toBe('a\\*b');
  });

  test('a random mix of marks round-trips', () => {
    const marks = [
      {},
      { bold: true },
      { underline: true },
      { link: 'https://x.y/' },
      {
        highlight: HIGHLIGHTS.pink,
      },
      { highlight: HIGHLIGHT_YELLOW, bold: true },
    ];
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 16807) % 2147483647;
      return seed % n;
    };
    for (let k = 0; k < 200; k++) {
      const runs = Array.from({ length: 1 + rand(5) }, () => ({
        ...(marks[rand(marks.length)] as object),
        text: ['a', '*', ' ', '=', '[', ']', 'b c'][rand(7)] as string,
      }));
      const once = serializeRichText([{ kind: 'paragraph', runs }]);
      expect(serializeRichText(parseRichText(once))).toBe(once);
    }
  });
});

describe('editing rich text', () => {
  const doc = () => parseRichText('**ab**cd\n• one\n☐ two');

  test('typing takes the marks before the caret; line breaks continue lists', () => {
    const typed = insertText(doc(), range([0, 2], [0, 2]), 'X');
    expect(serializeRichText(typed.text).split('\n')[0]).toBe('**abX**cd');
    const pasted = insertText(doc(), range([1, 3], [1, 3]), 'a\nb');
    expect(serializeRichText(pasted.text)).toBe('**ab**cd\n• onea\n• b\n☐ two');
    expect(pasted.caret).toEqual(at(2, 1));
  });

  test('Enter goes on with a list, ends it on an empty item, and leaves headings', () => {
    let edit = breakLine(doc(), range([2, 3], [2, 3]));
    expect(serializeRichText(edit.text)).toBe('**ab**cd\n• one\n☐ two\n☐ ');
    edit = breakLine(edit.text, range([3, 0], [3, 0]));
    expect(serializeRichText(edit.text)).toBe('**ab**cd\n• one\n☐ two\n');
    const heading = breakLine(parseRichText('## Title'), range([0, 5], [0, 5]));
    expect(serializeRichText(heading.text)).toBe('## Title\n');
    const ticked = breakLine(parseRichText('☑ done'), range([0, 4], [0, 4]));
    expect(serializeRichText(ticked.text)).toBe('☑ done\n☐ ');
  });

  test('Backspace at the start drops the marker, then joins lines', () => {
    const dropped = backspaceAtStart(doc(), 1);
    expect(serializeRichText(dropped?.text ?? [])).toBe('**ab**cd\none\n☐ two');
    const joined = backspaceAtStart(dropped?.text ?? [], 1);
    expect(serializeRichText(joined?.text ?? [])).toBe('**ab**cdone\n☐ two');
    expect(joined?.caret).toEqual(at(0, 4));
    expect(backspaceAtStart(doc(), 0)).toBeNull();
  });

  test('marks and block kinds over a range', () => {
    const r = range([0, 1], [1, 2]);
    expect(markIn(doc(), r, 'bold')).toBe(false);
    const bold = setMark(doc(), r, 'bold', true);
    expect(serializeRichText(bold)).toBe('**abcd**\n• **on**e\n☐ two');
    expect(markIn(bold, r, 'bold')).toBe(true);
    const hl = setMark(doc(), wholeRange(doc()), 'highlight', HIGHLIGHTS.green);
    expect(serializeRichText(hl)).toBe(
      '<mark style="background:#bfeedd">**ab**cd</mark>\n• <mark style="background:#bfeedd">one</mark>\n☐ <mark style="background:#bfeedd">two</mark>',
    );
    expect(serializeRichText(setBlockKind(doc(), r, 'number'))).toBe('1. **ab**cd\n2. one\n☐ two');
    expect(serializeRichText(setBlockKind(doc(), r, 'heading', 4))).toBe(
      '#### **ab**cd\n#### one\n☐ two',
    );
    expect(serializeRichText(toggleCheck(doc(), 2))).toBe('**ab**cd\n• one\n☑ two');
  });

  test('typing a marker and a space at the start of a line', () => {
    for (const [typed, out] of [
      ['- x', '• x'],
      ['* x', '• x'],
      ['1. x', '1. x'],
      ['[] x', '☐ x'],
      ['[x] x', '☑ x'],
      ['### x', '### x'],
    ] as const) {
      const text = parseRichText(typed.replace(/^([-*]|\d\.|#+)/, '\\$1'));
      const caret = at(0, typed.length - 1);
      const edit = autoFormat([{ kind: 'paragraph', runs: [{ text: typed }] }], caret);
      expect(serializeRichText(edit?.text ?? text)).toBe(out);
      expect(edit?.caret).toEqual(at(0, 0));
    }
    // Not mid-line, and not in a list already; a heading may be turned down.
    expect(autoFormat([{ kind: 'paragraph', runs: [{ text: 'a - ' }] }], at(0, 4))).toBeNull();
    expect(autoFormat(parseRichText('• - '), at(0, 2))).toBeNull();
    expect(
      autoFormat([{ kind: 'paragraph', runs: [{ text: '### ' }] }], at(0, 4), () => true),
    ).toBeNull();
  });
});

describe('links', () => {
  test('addresses are checked and completed', () => {
    expect(normalizeLink('devella.app')).toBe('https://devella.app/');
    expect(normalizeLink('a@b.co')).toBe('mailto:a@b.co');
    expect(normalizeLink('tel:+62123')).toBe('tel:+62123');
    expect(normalizeLink('javascript:alert(1)')).toBeNull();
    expect(normalizeLink('  #Page 2 ')).toBe('#Page 2');
    expect(normalizeLink('#')).toBeNull();
    expect(normalizeLink('')).toBeNull();
  });

  test('a page link finds its page by name or id', () => {
    const doc = example as unknown as Document;
    const sheet = doc.sheets[0];
    if (!sheet) throw new Error('no sheet');
    expect(pageOfLink(doc, `#${sheet.name.toUpperCase()}`)?.id).toBe(sheet.id);
    expect(pageOfLink(doc, `#${sheet.id}`)?.id).toBe(sheet.id);
    expect(pageOfLink(doc, '#nothing here')).toBeUndefined();
  });
});
