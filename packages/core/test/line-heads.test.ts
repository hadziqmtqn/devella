// The heads at a line's ends: which ones a line has, how they are set, drawn, hit and attached.

import { describe, expect, test } from 'vitest';
import {
  createDocumentStore,
  createEditor,
  type Document,
  type Element,
  type Frozen,
  hitsLine,
  LINE_HEADS,
  type LineHead,
  type LineRoute,
  lineBox,
  lineHeads,
  linePaths,
  loadDocument,
  type ShapeElement,
  syncLines,
  updateLines,
} from '../src';
import { BIND_GAP } from '../src/lines/attach';
import { headStrokes, lineKindOf } from '../src/lines/heads';
import { lineGeometry } from '../src/lines/route';
import { fakeContainer } from './fake-dom';
import { line, rect, table } from './fixtures';

const CROWS: readonly LineHead[] = ['one', 'many', 'one-or-many'];
const ROUTES: readonly LineRoute[] = ['straight', 'curve', 'elbow', 'smooth'];

const docWith = (elements: Element[]): Document => ({
  schemaVersion: 2,
  id: 'doc_heads',
  title: 'Heads',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements,
  assets: {},
});
const plain = (extra: Partial<ShapeElement> = {}): ShapeElement => ({
  ...line('l', 0, 0, 200, 0),
  shape: 'line',
  ...extra,
});
const arrow = (extra: Partial<ShapeElement> = {}) => plain({ shape: 'arrow', ...extra });
const strokes = (el: ShapeElement) => headStrokes(el, lineGeometry(el));
const store = (elements: Element[]) =>
  createDocumentStore(docWith(elements), { normalize: syncLines });
const byId = (d: Frozen<Document>, id: string) =>
  d.elements.find((el) => el.id === id) as Frozen<ShapeElement>;

function set(el: ShapeElement, changes: Parameters<typeof updateLines>[2]) {
  const s = store([el]);
  s.change((draft) => updateLines(draft, ['l'], changes));
  return byId(s.document, 'l');
}

describe('which heads a line has', () => {
  test('without the fields: an arrow has one at its end, a line none', () => {
    expect(lineHeads(plain())).toEqual({ start: 'none', end: 'none' });
    expect(lineHeads(arrow())).toEqual({ start: 'none', end: 'arrow' });
  });

  test('both fields load, and another value is refused', () => {
    for (const head of LINE_HEADS) {
      const el = arrow({ startHead: head, endHead: head });
      expect(byId(loadDocument(docWith([el])), 'l')).toEqual(el);
    }
    const bad = docWith([arrow({ endHead: 'two' as LineHead })]);
    expect(() => loadDocument(bad)).toThrow(/endHead/);
  });

  test('a line with other heads is neither a plain line nor an arrow', () => {
    expect(lineKindOf(plain())).toBe('line');
    expect(lineKindOf(arrow())).toBe('arrow');
    expect(lineKindOf(arrow({ startHead: 'arrow' }))).toBe('arrow');
    expect(lineKindOf(arrow({ endHead: 'none' }))).toBe('line');
    expect(lineKindOf(plain({ startHead: 'arrow' }))).toBeNull();
    expect(lineKindOf(arrow({ endHead: 'many' }))).toBeNull();
  });
});

describe('setting heads', () => {
  test('each end on its own', () => {
    const el = set(plain(), { startHead: 'one', endHead: 'many' });
    expect(el).toMatchObject({ shape: 'line', startHead: 'one', endHead: 'many' });
    expect(lineHeads(set(el as ShapeElement, { startHead: 'arrow' }))).toEqual({
      start: 'arrow',
      end: 'many',
    });
  });

  test('an arrowhead or none at the end is the kind itself, which older editors draw right', () => {
    const toArrow = set(plain({ endHead: 'many' }), { endHead: 'arrow' });
    expect(toArrow.shape).toBe('arrow');
    expect(toArrow).not.toHaveProperty('endHead');
    const toLine = set(arrow({ startHead: 'one' }), { startHead: 'none', endHead: 'none' });
    expect(toLine.shape).toBe('line');
    expect(toLine).not.toHaveProperty('startHead');
    expect(toLine).not.toHaveProperty('endHead');
  });

  test('a kind takes the place of the heads; values of the wrong type are ignored', () => {
    const both = { startHead: 'one', endHead: 'many' } as const;
    expect(lineHeads(set(plain(both), { shape: 'line' }))).toEqual({ start: 'none', end: 'none' });
    expect(lineHeads(set(plain(both), { shape: 'arrow' }))).toEqual({ start: 'one', end: 'arrow' });
    expect(set(plain(both), { endHead: 'two' as never, startHead: 3 as never })).toMatchObject(
      both,
    );
  });

  test('editor.updateLines sets them in one undo step, not for new lines; copies keep them', () => {
    const { container } = fakeContainer();
    const editor = createEditor(container, { document: docWith([plain()]), toolbar: false });
    editor.updateLines({ startHead: 'one', endHead: 'one-or-many' }, ['l']);
    expect(byId(editor.getDocument(), 'l')).toMatchObject({
      startHead: 'one',
      endHead: 'one-or-many',
    });
    expect(JSON.stringify(editor.getToolOptions('arrow'))).not.toContain('Head');
    editor.setSelection(['l']);
    const [copy] = editor.duplicateElements();
    expect(byId(editor.getDocument(), copy as string)).toMatchObject({
      startHead: 'one',
      endHead: 'one-or-many',
    });
    editor.undo();
    editor.undo();
    expect(byId(editor.getDocument(), 'l')).toEqual(plain());
    editor.destroy();
  });
});

describe('drawing', () => {
  test('the strokes of each head, at the end and mirrored at the start', () => {
    expect(strokes(plain())).toEqual([]);
    // One: a bar across the line, off the tip. Many: toes level with the tip, heel on the line.
    const [one] = strokes(plain({ endHead: 'one' }));
    expect(one).toEqual([
      { x: 188, y: expect.closeTo(-10) },
      { x: 188, y: expect.closeTo(10) },
    ]);
    const [foot, bar, ...rest] = strokes(plain({ endHead: 'one-or-many' }));
    expect(foot?.map((p) => p.x)).toEqual([200, 180, 200]);
    expect(foot?.[1].y).toBeCloseTo(0);
    expect(bar?.map((p) => p.x)).toEqual([173, 173]);
    expect(rest).toEqual([]);
    expect(strokes(plain({ startHead: 'many' }))[0]?.map((p) => p.x)).toEqual([0, 20, 0]);
    const [tip] = strokes(plain({ startHead: 'arrow' }));
    expect(tip?.[1]).toEqual({ x: 0, y: 0 });
    expect(tip?.[0].x).toBeGreaterThan(0);
  });

  test.each(ROUTES)('on a %s line both feet stand square on their ends', (route) => {
    const el = plain({ height: 120, route, bend: 30, startHead: 'many', endHead: 'many' });
    const g = lineGeometry(el);
    const [end, start] = strokes(el);
    for (const [foot, tip] of [
      [end, g.end],
      [start, g.start],
    ] as const) {
      if (foot?.length !== 3) throw new Error('no foot');
      const [a, , b] = foot;
      expect((a.x + b.x) / 2).toBeCloseTo(tip.x);
      expect((a.y + b.y) / 2).toBeCloseTo(tip.y);
    }
    // An elbow and an S-curve arrive flat, so the toes are above each other.
    if (route === 'elbow' || route === 'smooth') expect(end?.[0].x).toBeCloseTo(200);
  });

  test('on a short line, and a short last leg of an elbow, the heads stay apart', () => {
    for (const endHead of CROWS) {
      const short = plain({ width: 24, startHead: endHead, endHead });
      const all = strokes(short);
      const half = all.length / 2;
      const ends = all.slice(0, half).flat();
      const starts = all.slice(half).flat();
      expect(Math.min(...ends.map((p) => p.x))).toBeGreaterThan(
        Math.max(...starts.map((p) => p.x)),
      );
      const elbow = plain({ height: 90, route: 'elbow', bend: 80, endHead });
      expect(Math.min(...strokes(elbow).flatMap((s) => s.map((p) => p.x)))).toBeGreaterThan(180);
    }
    for (const el of [plain({ width: 0, endHead: 'one-or-many' })]) {
      expect(linePaths(el).head).not.toContain('NaN');
    }
  });

  test('neat as strokes, hand-drawn in ink, with the head whole when the line is dashed', () => {
    for (const head of CROWS) {
      const neat = linePaths(plain({ startHead: head, endHead: head, strokeStyle: 'neat' }));
      expect(neat.ink).toBe('');
      expect(neat.head.match(/M/g)).toHaveLength(head === 'one-or-many' ? 4 : 2);
      const hand = plain({ strokeStyle: 'hand', wobble: 1, seed: 7 });
      const without = linePaths(hand);
      const drawn = linePaths({ ...hand, endHead: head });
      expect(drawn.body).toBe(without.body);
      expect(drawn.ink.length).toBeGreaterThan(without.ink.length);
      expect(drawn.ink).not.toContain('NaN');
      // The cache tells them apart.
      expect(linePaths(hand)).toEqual(without);
    }
  });

  test('the box takes them in, and a press on one takes the line', () => {
    const el = plain({ startHead: 'many', endHead: 'many' });
    expect(lineBox(el).y).toBeLessThanOrEqual(-10);
    expect(lineBox(plain()).y).toBeGreaterThan(-5);
    expect(hitsLine(el, { x: 198, y: 9 }, 1)).toBe(true);
    expect(hitsLine(plain(), { x: 198, y: 9 }, 1)).toBe(false);
  });
});

describe('on a block', () => {
  const tied = (extra: Partial<ShapeElement>, to = 'b', row?: number) =>
    plain({
      startBinding: { elementId: 'a' },
      endBinding: row === undefined ? { elementId: to } : { elementId: to, row },
      ...extra,
    });

  test.each(ROUTES)('a crow’s foot stands on the edge, other ends stay off it (%s)', (route) => {
    for (const head of CROWS) {
      const s = store([rect('a', 0, 0), rect('b', 300, 0), tied({ route, endHead: head })]);
      const l = byId(s.document, 'l');
      expect(l.x).toBeCloseTo(100 + BIND_GAP);
      expect(l.x + l.width).toBeCloseTo(300);
    }
  });

  test('on a table row too, and the end moves as its head changes', () => {
    const s = store([rect('a', 0, 0), table('t', 300, 0), tied({ endHead: 'many' }, 't', 1)]);
    const end = () => byId(s.document, 'l').x + byId(s.document, 'l').width;
    expect(end()).toBeCloseTo(300);
    s.change((draft) => updateLines(draft, ['l'], { endHead: 'arrow' }));
    expect(end()).toBeCloseTo(300 - BIND_GAP);
    s.undo();
    expect(end()).toBeCloseTo(300);
  });
});
