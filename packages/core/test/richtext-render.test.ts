// Rich text laid out, drawn as SVG and read back from the typing surface's DOM; the editor's
// rich text commands and what a press on rich text does on the canvas.

import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  createDocumentStore,
  type Document,
  layoutRichText,
  renderNote,
  renderText,
  setTextMeasurer,
  type TextMeasurer,
  toSvgString,
} from '../src';
import { RichTextActions } from '../src/richtext/api';
import { colorHex, drawRich, readRich } from '../src/richtext/dom';
import { linkAt } from '../src/richtext/layout';
import { parseRichText, serializeRichText } from '../src/richtext/markdown';
import { FakeDocument, type FakeElement } from './fake-dom';
import { note, style, textBox } from './fixtures';

// Half an em per character, bold or not; the baseline 0.8 em below the line's ink top.
const fake: TextMeasurer = {
  width: (text, font) => (Array.from(text).length * font.size) / 2,
  metrics: (font) => ({ ascent: font.size * 0.8, descent: font.size * 0.2 }),
};

afterEach(() => setTextMeasurer(null));

describe('laying out rich text', () => {
  test('words stay whole across formats; headings and list items have their size and indent', () => {
    setTextMeasurer(fake);
    // 20 px text: 10 px a character.
    const layout = layoutRichText('ab**cd** ef gh\n## Big\n• item', style, 80);
    expect(layout.lines.map((line) => line.text)).toEqual(['abcd ef', 'gh', 'Big', 'item']);
    const [first, , heading, item] = layout.lines;
    expect(first?.pieces.map((p) => [p.text, p.x, !!p.marks.bold])).toEqual([
      ['ab', 0, false],
      ['cd', 20, true],
      [' ef', 40, false],
    ]);
    expect(heading).toMatchObject({ size: 32, height: 32 * 1.3, indent: 0 });
    expect(item?.indent).toBeCloseTo(20 * 0.95);
    expect(item?.marker).toEqual({ kind: 'bullet' });
    expect(layout.height).toBeCloseTo(26 * 3 + 32 * 1.3);
  });

  test('a link is found under a point', () => {
    setTextMeasurer(fake);
    const layout = layoutRichText('go [here](#Page 2) now'.replace(' 2)', '%202)'), style, null);
    expect(linkAt(layout, { x: 45, y: 10 }, 200, 'left')).toBe('#Page 2');
    expect(linkAt(layout, { x: 5, y: 10 }, 200, 'left')).toBeNull();
  });
});

describe('drawing rich text', () => {
  test('plain text draws as before: a tspan per line, nothing else', () => {
    setTextMeasurer(fake);
    const svg = toSvgString(renderText(textBox('t', 0, 0, 'one\ntwo')));
    expect(svg).toContain('>one</tspan>');
    expect(svg).not.toContain('data-rich');
  });

  test('marks, highlights, links and list markers', () => {
    setTextMeasurer(fake);
    const md = [
      '# Title',
      'a **bold** <u>under</u> ==mark== [link](https://x.y/)',
      '• dot',
      '1. first',
      '☑ done',
    ].join('\n');
    const svg = toSvgString(renderText(textBox('t', 0, 0, md, 600)));
    expect(svg).toContain('font-size="44"');
    expect(svg).toContain('<tspan font-weight="700">bold</tspan>');
    expect(svg).toContain('data-underline');
    expect(svg).toContain('data-link-line');
    expect(svg).toMatch(/<rect data-highlight[^>]*fill="#ffe27a"/);
    expect(svg).toContain('data-link="https://x.y/"');
    expect(svg).toContain('data-marker="bullet"');
    expect(svg).toContain('>1.</text>');
    expect(svg).toContain('data-marker="check" data-checked');
    // A ticked item's words are faded.
    expect(svg).toContain('fill-opacity="0.5"');
  });

  test('a note keeps links in their ink; highlighted words are dark on light ink', () => {
    setTextMeasurer(fake);
    const n = {
      ...note('n', 0, 0, '==hi== [a](https://x.y/)'),
      style: { ...style, color: '#f5f5f5' },
    };
    const svg = toSvgString(renderNote(n));
    expect(svg).toMatch(/<tspan fill="#2b2840">hi<\/tspan>/);
    expect(svg).toMatch(/fill="#2f6fd6">a<\/tspan>/);
  });
});

describe('the typing surface DOM', () => {
  const doc = new FakeDocument();
  const root = () => doc.createElement('div') as FakeElement;
  const asDom = (el: FakeElement) => el as unknown as Element;

  test('drawn, then read back as the same rich text; drawn again only when changed', () => {
    const el = root();
    const text = parseRichText(
      '## Head\n• **b** [l](#P) <mark style="background:#ffc2d4">m</mark>\n☑ x',
    );
    expect(drawRich(asDom(el), text, style)).toBe(true);
    expect(serializeRichText(readRich(asDom(el)))).toBe(serializeRichText(text));
    expect(drawRich(asDom(el), text, style)).toBe(false);
    const heading = el.children[0];
    expect(heading?.getAttribute('style')).toBe('font-size:calc(32px * var(--devella-zoom,1))');
    expect(el.children[1]?.getAttribute('style')).toBe('--in:0.95em');
  });

  test('what the browser makes on its own is read too', () => {
    const el = root();
    const block = doc.createElement('div');
    const strong = doc.createElement('strong');
    strong.append(doc.createTextNode('bold'));
    const span = doc.createElement('span');
    span.setAttribute('data-link', 'https://a.b/');
    span.append(doc.createTextNode(' link'));
    block.append(strong, span);
    el.append(doc.createTextNode('loose'), block);
    expect(serializeRichText(readRich(asDom(el)))).toBe('loose\n**bold**[ link](https://a.b/)');
  });

  test('colours read as hex', () => {
    expect(colorHex('rgb(255, 194, 212)')).toBe('#ffc2d4');
    expect(colorHex('#ABC')).toBe('#aabbcc');
    expect(colorHex('rgba(0, 0, 0, 0)')).toBeNull();
    expect(colorHex('transparent')).toBeNull();
  });
});

describe('rich text commands', () => {
  const docWith = (elements: Document['elements']): Document => ({
    schemaVersion: 2,
    id: 'd',
    title: 'Rich',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [
      {
        id: 'sh_far',
        name: 'Far page',
        x: 3000,
        y: 0,
        width: 400,
        height: 300,
        paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#dde3ee' },
        order: 0,
      },
    ],
    elements,
    assets: {},
  });
  const setup = (elements: Document['elements'], selected: string[] = []) => {
    const store = createDocumentStore(docWith(elements));
    const open = vi.fn();
    const actions = new RichTextActions({
      store,
      selection: () => selected,
      editing: {
        editing: null,
        format: () => false,
        formatState: () => null,
        selection: () => null,
        refocus: () => false,
      },
      size: () => ({ width: 800, height: 600 }),
      open,
    });
    const text = (id: string) => {
      const el = store.document.elements.find((e) => e.id === id);
      return el && 'text' in el ? el.text : undefined;
    };
    return { store, actions, open, text };
  };

  test('formatText on selected blocks formats all their text, one undo step; locked ones stay', () => {
    const locked = { ...textBox('l', 0, 300, 'x'), locked: true };
    const { store, actions, text } = setup(
      [textBox('a', 0, 0, 'one\ntwo'), note('b', 0, 100, 'three'), locked],
      ['a', 'b', 'l'],
    );
    expect(actions.commands.formatText({ list: 'check', highlight: '#BFEEDD' })).toBe(true);
    expect(text('a')).toBe(
      '☐ <mark style="background:#bfeedd">one</mark>\n☐ <mark style="background:#bfeedd">two</mark>',
    );
    expect(text('l')).toBe('x');
    expect(actions.commands.getTextFormat(['a', 'b'])).toMatchObject({
      list: 'check',
      highlight: '#bfeedd',
    });
    // The locked block has neither, so together they have none.
    expect(actions.commands.getTextFormat()).toMatchObject({ list: null, highlight: null });
    expect(actions.commands.getTextFormat(['a'])).toMatchObject({ list: 'check' });
    store.undo();
    expect(text('a')).toBe('one\ntwo');
    expect(text('b')).toBe('three');
    // Not a valid colour, or nothing to change.
    expect(actions.commands.formatText({ highlight: 'red' })).toBe(false);
    expect(actions.commands.formatText({ list: 'none' })).toBe(false);
    expect(actions.commands.getTextFormat([])).toBeNull();
  });

  test('a heading at the block size is plain text; a heading replaces a list', () => {
    const { actions, text } = setup([textBox('a', 0, 0, '• one')], ['a']);
    expect(actions.commands.formatText({ heading: 'XL' })).toBe(true);
    expect(text('a')).toBe('# one');
    // The fixture style is 20 px, not a heading size, so S (18) is a heading.
    expect(actions.commands.formatText({ heading: 'S' })).toBe(true);
    expect(text('a')).toBe('#### one');
    expect(actions.commands.formatText({ heading: null })).toBe(true);
    expect(text('a')).toBe('one');
  });

  test('openLink shows a page, opens a web address, and refuses the rest', () => {
    const { store, actions, open } = setup([]);
    expect(actions.openLink('#far PAGE')).toBe(true);
    expect(store.document.viewport.x).toBeLessThan(-2000);
    expect(actions.openLink('#Nowhere')).toBe(false);
    expect(actions.openLink('devella.app')).toBe(true);
    expect(open).toHaveBeenCalledWith('https://devella.app/');
    expect(actions.openLink('javascript:alert(1)')).toBe(false);
  });

  test('a press on a checklist box ticks it; Ctrl/Cmd + press on a link follows it', () => {
    setTextMeasurer(fake);
    const { store, actions, open, text } = setup([
      textBox('a', 100, 100, '☐ task\n[site](https://x.y/)'),
    ]);
    const el = store.document.elements[0];
    if (!el) throw new Error('no block');
    // The box sits in the indent of the first line (20 px text, 26 px lines).
    const box = actions.action(el, { x: 106, y: 112 }, false);
    expect(box?.cursor).toBe('pointer');
    box?.run();
    expect(text('a')).toBe('☑ task\n[site](https://x.y/)');
    expect(actions.action(el, { x: 150, y: 112 }, false)).toBeNull();
    // The link on the second line, only with Ctrl/Cmd.
    expect(actions.action(el, { x: 110, y: 140 }, false)).toBeNull();
    actions.action(el, { x: 110, y: 140 }, true)?.run();
    expect(open).toHaveBeenCalledWith('https://x.y/');
  });
});
