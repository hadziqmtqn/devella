// Text layout, its cache, compact Markdown, the measured boxes of text and notes, and how they draw.

import { afterEach, describe, expect, test } from 'vitest';
import {
  blockLayout,
  breakLines,
  createDocumentStore,
  type Document,
  type Element,
  fontFamily,
  INK,
  layoutText,
  loadDocument,
  localBox,
  markdownToPlain,
  measureTextBlock,
  NOTE_COLORS,
  type NoteElement,
  noteBox,
  plainToMarkdown,
  renderNote,
  renderScene,
  renderText,
  resetTextLayouts,
  type ShapeElement,
  setTextMeasurer,
  type TextElement,
  type TextMeasurer,
  textBox,
  textLayoutGeneration,
  toSvgString,
} from '../src';
import { deepFreeze } from '../src/store/freeze';
import { example, line, rect, style, v1Doc } from './fixtures';

// 10 px per character at 20 px, so widths are easy to count; every font has the same metrics.
const fake = (): TextMeasurer & { calls: number } => {
  const m = {
    calls: 0,
    width(text: string, font: { size: number }) {
      m.calls += 1;
      return (Array.from(text).length * font.size) / 2;
    },
    metrics: (font: { size: number }) => ({ ascent: font.size * 0.8, descent: font.size * 0.2 }),
  };
  return m;
};

afterEach(() => {
  setTextMeasurer(null);
});

const tens = (s: string) => Array.from(s).length * 10;

const text = (extra: Partial<TextElement> = {}): TextElement => ({
  id: 't',
  type: 'text',
  parentId: null,
  x: 10,
  y: 20,
  rotation: 0,
  z: 0,
  locked: false,
  text: 'Hello',
  style,
  width: 100,
  autoWidth: false,
  ...extra,
});

const note = (extra: Partial<NoteElement> = {}): NoteElement => ({
  id: 'n',
  type: 'note',
  parentId: null,
  x: 0,
  y: 0,
  rotation: 0,
  z: 0,
  locked: false,
  text: '',
  style,
  width: 200,
  minHeight: 100,
  color: NOTE_COLORS.yellow as string,
  padding: 20,
  ...extra,
});

describe('breaking lines', () => {
  test('without a width, lines break only at newlines', () => {
    expect(breakLines('one two three', null, tens)).toEqual(['one two three']);
    expect(breakLines('a\nb\n', null, tens)).toEqual(['a', 'b', '']);
    expect(breakLines('', null, tens)).toEqual(['']);
  });

  test('lines break after the spaces between words, which do not count at the end', () => {
    expect(breakLines('one two three', 70, tens)).toEqual(['one two', 'three']);
    expect(breakLines('abc   def', 30, tens)).toEqual(['abc', 'def']);
    expect(breakLines('one\ntwo three', 70, tens)).toEqual(['one', 'two', 'three']);
  });

  test('leading spaces are kept as typed', () => {
    expect(breakLines('  indented', 1000, tens)).toEqual(['  indented']);
  });

  test('a word wider than the line is split, at least one character per line', () => {
    expect(breakLines('abcdefghij', 30, tens)).toEqual(['abc', 'def', 'ghi', 'j']);
    expect(breakLines('go abcdef', 30, tens)).toEqual(['go', 'abc', 'def']);
    expect(breakLines('abc', 5, tens)).toEqual(['a', 'b', 'c']);
  });

  test('a split never cuts a character in half', () => {
    expect(breakLines('😀😀😀', 20, tens)).toEqual(['😀😀', '😀']);
  });
});

describe('laying out text', () => {
  test('lines are measured with the injected measurer and stacked by the line height', () => {
    setTextMeasurer(fake());
    const layout = layoutText('one two three', style, 70);
    expect(layout.lines).toEqual([
      { text: 'one two', width: 70 },
      { text: 'three', width: 50 },
    ]);
    expect(layout.width).toBe(70);
    expect(layout.lineHeight).toBe(26);
    expect(layout.height).toBe(52);
    // The glyphs sit in the middle of each line, as CSS lays out a line box.
    expect(layout.baseline).toBeCloseTo(3 + 16);
  });

  test('a layout is cached by text, width and style', () => {
    const m = fake();
    setTextMeasurer(m);
    const first = layoutText('Hello there', style, 200);
    const calls = m.calls;
    expect(layoutText('Hello there', style, 200)).toBe(first);
    expect(m.calls).toBe(calls);
    expect(layoutText('Hello there', style, 50)).not.toBe(first);
    expect(layoutText('Hello there', { ...style, fontSize: 30 }, 200)).not.toBe(first);
    expect(layoutText('Hello there', { ...style, font: 'Caveat' }, 200)).not.toBe(first);
  });

  test('resetting (fonts loaded) or a new measurer drops every layout', () => {
    setTextMeasurer(fake());
    const first = layoutText('Hello', style, null);
    const generation = textLayoutGeneration();
    resetTextLayouts();
    expect(textLayoutGeneration()).toBe(generation + 1);
    const second = layoutText('Hello', style, null);
    expect(second).not.toBe(first);
    expect(second).toEqual(first);
    setTextMeasurer({ ...fake(), width: (s) => s.length * 3 });
    expect(layoutText('Hello', style, null).width).toBe(15);
  });

  test('a width that is not a number does not wrap', () => {
    expect(layoutText('one two', style, Number.NaN).lines).toHaveLength(1);
  });

  test('families get the bundled default and handwriting fallbacks', () => {
    expect(fontFamily('Caveat')).toBe(
      "'Caveat', 'Patrick Hand', 'Segoe Print', 'Bradley Hand', 'Chalkboard SE', cursive",
    );
    expect(fontFamily('Patrick Hand')).toBe(
      "'Patrick Hand', 'Segoe Print', 'Bradley Hand', 'Chalkboard SE', cursive",
    );
    expect(fontFamily("It's")).toMatch(/^'It\\'s', /);
  });
});

describe('compact Markdown', () => {
  test('typed text is escaped, so it reads back as the same words', () => {
    const typed = [
      'plain words',
      '**not bold** and ==not marked==',
      '[not a link](x) \\ back',
      '<u>not underlined</u> <mark>nor this</mark>',
      '# not a heading',
      '1. not a list',
      '• nor this',
      '☐ nor a checkbox',
      '',
      '  spaced  ',
    ];
    for (const plain of typed) {
      expect(markdownToPlain(plainToMarkdown(plain))).toBe(plain);
    }
    expect(plainToMarkdown('a*b')).toBe('a\\*b');
    expect(plainToMarkdown('# hi\nok')).toBe('\\# hi\nok');
  });

  test('markers in a document are dropped from what shows', () => {
    expect(markdownToPlain('## Plan\n**bold** ==mark== <u>under</u>')).toBe(
      'Plan\nbold mark under',
    );
    expect(markdownToPlain('see [the spec](https://example.com)')).toBe('see the spec');
    expect(markdownToPlain('<mark style="background:#ffeeaa">hi</mark>')).toBe('hi');
    expect(markdownToPlain('a [b] c')).toBe('a [b] c');
  });
});

describe('measured boxes', () => {
  test('a text box that follows its text is as wide as its widest line', () => {
    setTextMeasurer(fake());
    expect(textBox(text({ text: 'Hello\nHi', autoWidth: true }))).toEqual({
      x: 10,
      y: 20,
      width: 50,
      height: 52,
    });
    // Empty, it keeps one line and a little width, so it can still be clicked.
    expect(textBox(text({ text: '', autoWidth: true }))).toMatchObject({ width: 12, height: 26 });
  });

  test('a text box of fixed width wraps, and its height follows the lines', () => {
    setTextMeasurer(fake());
    const box = textBox(text({ text: 'one two three four', width: 90 }));
    expect(box).toMatchObject({ width: 90, height: 26 * 3 });
    // Markdown markers take no room.
    expect(textBox(text({ text: '**Hello**', autoWidth: true })).width).toBe(50);
  });

  test('a note is at least minHeight, and grows with its text plus padding', () => {
    setTextMeasurer(fake());
    expect(noteBox(note())).toEqual({ x: 0, y: 0, width: 200, height: 100 });
    // 160 px inside the padding: five lines of 26 px, plus 2 × 20.
    const long = note({ text: 'one two three four five six seven eight nine ten eleven twelve' });
    expect(blockLayout(long).lines.map((l) => l.text)).toEqual([
      'one two three',
      'four five six',
      'seven eight nine',
      'ten eleven',
      'twelve',
    ]);
    expect(noteBox(long).height).toBe(26 * 5 + 40);
  });

  test('localBox, and so selection and hit tests, use the measured box', () => {
    setTextMeasurer(fake());
    expect(localBox(text({ text: 'Hi', autoWidth: true }))).toMatchObject({ width: 20 });
    expect(localBox(note({ minHeight: 10, text: 'x' }))).toMatchObject({ height: 26 + 40 });
  });

  test('a frozen block keeps its layout until fonts load', () => {
    setTextMeasurer(fake());
    const el = deepFreeze(text({ text: 'Hello' }));
    const first = blockLayout(el);
    expect(blockLayout(el)).toBe(first);
    resetTextLayouts();
    expect(blockLayout(el)).not.toBe(first);
  });

  test('measureTextBlock sizes text and notes, and nothing else', () => {
    setTextMeasurer(fake());
    expect(measureTextBlock(text({ autoWidth: true }))).toEqual({ width: 50, height: 26 });
    expect(measureTextBlock(note())).toEqual({ width: 200, height: 100 });
    expect(measureTextBlock(rect('r', 0, 0))).toBeNull();
  });

  test('v1 lines attach to text by its measured size', () => {
    // "Hello" at 20 px is 50 px wide by the estimate: a line from x = 58 starts within 12 px.
    const hello = text({ id: 'h', x: 0, y: 0, autoWidth: true, width: 300 });
    const near = loadDocument(v1Doc([hello, line('l', 58, 10, 300, 10)]), {
      measure: measureTextBlock,
    });
    expect((near.elements[1] as ShapeElement).startBinding).toEqual({ elementId: 'h' });
    const far = loadDocument(v1Doc([hello, line('l', 70, 10, 300, 10)]), {
      measure: measureTextBlock,
    });
    expect((far.elements[1] as ShapeElement).startBinding).toBeUndefined();
  });
});

describe('drawing text and notes', () => {
  test('each line is a tspan, placed by the layout', () => {
    setTextMeasurer(fake());
    const svg = toSvgString(renderText(text({ text: 'one two three', width: 70 })));
    expect(svg).toContain("font-family=\"'Patrick Hand', ");
    expect(svg).toContain('font-size="20"');
    expect(svg).toContain('<tspan x="10" y="39">one two</tspan>');
    expect(svg).toContain('<tspan x="10" y="65">three</tspan>');
    // Automatic ink comes from the surface; spaces are kept as measured.
    expect(svg).toContain(`style="white-space:pre;fill:var(--devella-ink,${INK.dark})"`);
  });

  test('a colour, an alignment and a turn are drawn as set', () => {
    setTextMeasurer(fake());
    const el = text({
      text: 'Hi',
      rotation: 90,
      style: { ...style, color: '#ff0000', align: 'center' },
    });
    const svg = toSvgString(renderText(el));
    expect(svg).toContain('fill="#ff0000"');
    expect(svg).toContain('text-anchor="middle"');
    expect(svg).toContain('<tspan x="60"');
    expect(svg).toContain('transform="rotate(90 60 33)"');
    expect(svg).not.toContain('--devella-ink');
  });

  test('a note is a card in its colour with tape, or a pin; its automatic ink is dark', () => {
    setTextMeasurer(fake());
    const taped = toSvgString(renderNote(note({ text: 'Hi', color: NOTE_COLORS.pink })));
    expect(taped).toContain('data-note=""');
    expect(taped).toContain('fill="#fde4ec"');
    expect(taped).toContain('data-tape=""');
    expect(taped).not.toContain('data-pin');
    expect(taped).toContain(`fill="${INK.dark}"`);
    // The text sits inside the padding.
    expect(taped).toContain('<tspan x="20" y="39">Hi</tspan>');

    const pinned = toSvgString(renderNote(note({ pinned: true })));
    expect(pinned).toContain('data-pin=""');
    expect(pinned).not.toContain('data-tape');
  });

  test('six pastel note colours', () => {
    expect(Object.keys(NOTE_COLORS)).toEqual([
      'pink',
      'purple',
      'green',
      'yellow',
      'orange',
      'blue',
    ]);
  });

  test('automatic ink is light on dark paper and a dark canvas, dark elsewhere', () => {
    const base = structuredClone(example) as Document;
    const sheet = { ...(base.sheets[0] as Document['sheets'][number]), id: 's' };
    const dark: Document = {
      ...base,
      layout: { mode: 'free', notebookGap: 48 },
      canvas: { color: '#1e1d2b', template: 'blank' },
      sheets: [{ ...sheet, paper: { ...sheet.paper, color: '#22212e' } }],
      elements: [{ ...text(), parentId: 's' } as Element, text({ id: 'loose' })],
    };
    const svg = toSvgString(renderScene(createDocumentStore(dark).document, { idPrefix: 'd' }));
    expect(svg).toContain(`style="--devella-ink:${INK.light}"><g data-id="t">`);
    expect(svg).toContain(
      `<g data-layer="loose" data-tone="dark" style="--devella-ink:${INK.light}">`,
    );

    const light = { ...dark, canvas: { color: null, template: 'blank' as const }, sheets: [sheet] };
    const lit = toSvgString(renderScene(createDocumentStore(light).document, { idPrefix: 'd' }));
    expect(lit).toContain(`style="--devella-ink:${INK.dark}"><g data-id="t">`);
    expect(lit).toContain(
      `<g data-layer="loose" data-tone="light" style="--devella-ink:${INK.dark}">`,
    );
  });

  test('drawing reads the measurer once per text and size', () => {
    const m = fake();
    setTextMeasurer(m);
    const el = deepFreeze(text({ text: 'one two three', width: 70 }));
    renderText(el);
    const calls = m.calls;
    renderText(el);
    textBox(el);
    expect(m.calls).toBe(calls);
  });
});
