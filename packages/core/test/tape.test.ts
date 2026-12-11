// Washi tape and recall covers (#35): laying a strip with the tool, how it is drawn (the
// prototype's 9 Dec look, the same in exports), and peeking under a cover with a double-click,
// or a single click in reading mode, which is never saved.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createDocumentStore,
  createEditor,
  createEmptyDocument,
  type Document,
  type Element,
  renderExportSvg,
  resolveScope,
  type Sheet,
  type TapeElement,
} from '../src';
import { AS_CHOSEN } from '../src/color';
import { toSvgString } from '../src/render/svg';
import { addTape } from '../src/tape/commands';
import { CoverPeek } from '../src/tape/peek';
import {
  renderTape,
  TAPE_OPACITY,
  tapeGeometry,
  tapeOutline,
  tapePattern,
} from '../src/tape/render';
import { snapAngle } from '../src/tape/tool';
import { type FakeElement, fakeContainer } from './fake-dom';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const page = (id: string, x: number): Sheet => ({
  id,
  name: id,
  x,
  y: 0,
  width: 800,
  height: 1000,
  paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
  order: x,
});

const tape = (extra: Partial<TapeElement> = {}): TapeElement => ({
  id: 'tp',
  type: 'tape',
  parentId: null,
  x: 100,
  y: 100,
  rotation: 0,
  z: 0,
  locked: false,
  color: '#f4b6c6',
  size: 26,
  pattern: 'plain',
  seed: 7,
  points: [
    [0, 0],
    [200, 0],
  ],
  ...extra,
});

function docWith(elements: Element[], sheets: Sheet[] = []): Document {
  return { ...createEmptyDocument('Tape'), sheets, elements };
}

function mount(elements: Element[] = [], sheets: Sheet[] = []) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, { document: docWith(elements, sheets), toolbar: false });
  const svg = root.children[0] as FakeElement & Record<string, unknown>;
  const captured = new Set<number>();
  Object.assign(svg, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id),
  });
  const pointer = (type: string, x: number, y: number, shiftKey = false) =>
    svg.dispatch({
      ...{ type, clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'mouse' },
      ...{ shiftKey, altKey: false, ctrlKey: false, metaKey: false, detail: 1 },
      preventDefault() {},
    });
  const drag = (from: [number, number], to: [number, number], shiftKey = false) => {
    pointer('pointerdown', from[0], from[1], shiftKey);
    pointer('pointermove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, shiftKey);
    pointer('pointermove', to[0], to[1], shiftKey);
    pointer('pointerup', to[0], to[1], shiftKey);
    vi.advanceTimersByTime(20);
  };
  const tapes = () => editor.getDocument().elements.filter((el) => el.type === 'tape');
  return { editor, svg, pointer, drag, tapes };
}

describe('the washi tape tool', () => {
  test('a drag lays a strip in the tool strip settings, one undo step; the tool stays', () => {
    const { editor, drag, tapes } = mount();
    editor.setDrawingDefaults('washi', { color: '#b5e3cc', size: 36, pattern: 'dots' });
    editor.setTool('washi');
    drag([100, 200], [300, 260]);
    const [strip] = tapes() as TapeElement[];
    expect(strip).toMatchObject({
      x: 100,
      y: 200,
      color: '#b5e3cc',
      size: 36,
      pattern: 'dots',
      points: [
        [0, 0],
        [200, 60],
      ],
    });
    expect(strip?.cover).toBeUndefined();
    expect(Number.isInteger(strip?.seed)).toBe(true);
    expect(editor.getTool()).toBe('washi');
    editor.undo();
    expect(tapes()).toHaveLength(0);
  });

  test('Shift turns it in 15° steps; a click lays a short, slightly turned piece', () => {
    const { editor, drag, pointer, tapes } = mount();
    editor.setTool('washi');
    drag([100, 100], [300, 112], true);
    const [level] = tapes() as TapeElement[];
    expect(level?.points[1][1]).toBe(0);
    pointer('pointerdown', 400, 300);
    pointer('pointerup', 400, 300);
    const piece = tapes()[1] as TapeElement;
    expect(piece.x).toBe(330);
    expect(piece.y).toBe(305);
    expect(piece.points[1]).toEqual([140, -10]);
    const snapped = snapAngle({ x: 0, y: 0 }, { x: 100, y: 30 });
    expect(snapped.y).toBeCloseTo(Math.hypot(100, 30) * Math.sin(Math.PI / 12), 5);
  });

  test('a strip goes on the page under its first end, in its coordinates, as a cover when set', () => {
    const store = createDocumentStore(docWith([], [page('p1', 1000)]));
    let id = '';
    store.change((draft) => {
      id = addTape(
        draft,
        { x: 1100, y: 50 },
        { x: 1300, y: 50 },
        {
          color: '#d7c9f4',
          size: 26,
          pattern: 'grid',
          cover: true,
        },
      );
    });
    const el = store.document.elements.find((e) => e.id === id) as TapeElement;
    expect(el).toMatchObject({ parentId: 'p1', x: 100, y: 50, cover: true, pattern: 'grid' });
  });
});

describe('how tape is drawn', () => {
  const ctx = { idPrefix: 't' };
  const svgOf = (el: TapeElement) => toSvgString(renderTape(el, ctx, AS_CHOSEN));

  test('see-through at 78% with a two-layer shadow, sheens, edges, grain and a rim', () => {
    const svg = svgOf(tape());
    expect(TAPE_OPACITY).toBe(0.78);
    expect(svg).toContain('data-tape-body="" ');
    expect(svg).toContain('fill="#f4b6c6" fill-opacity="0.78"');
    expect(svg).toContain('transform="translate(1.4 2.8)" fill="#000000" fill-opacity="0.05"');
    expect(svg).toContain('transform="translate(0.6 1.4)" fill="#000000" fill-opacity="0.1"');
    // Three sheens on a strip longer than 120 px; a light top edge, a dark bottom edge, grain.
    expect(svg.match(/fill="#ffffff" fill-opacity="0\.(22|18|16)"/g)).toHaveLength(3);
    expect(svg).toContain('stroke="#ffffff" stroke-opacity="0.5" stroke-width="1"');
    expect(svg).toContain('stroke="#000000" stroke-opacity="0.12" stroke-width="1.2"');
    expect(svg.match(/stroke-opacity="0.1" stroke-width="0.6"/g)).toHaveLength(3);
    expect(svg).toContain('stroke="#000000" stroke-opacity="0.09" stroke-width="0.6"');
    expect(svg).toContain('<clipPath id="t-tape-tp">');
    // A short strip has two sheens.
    const short = svgOf(
      tape({
        points: [
          [0, 0],
          [100, 0],
        ],
      }),
    );
    expect(short.match(/fill="#ffffff" fill-opacity="0\.(22|18|16)"/g)).toHaveLength(2);
  });

  test('a recall cover is opaque; it turns with its points', () => {
    const svg = svgOf(
      tape({
        cover: true,
        points: [
          [0, 0],
          [0, 100],
        ],
      }),
    );
    expect(svg).toContain('data-tape="cover"');
    expect(svg).toContain('fill-opacity="1"');
    expect(svg).toContain('transform="translate(100 100) rotate(90)"');
  });

  test('torn ends come from the seed; patterns are white over the colour', () => {
    const g = tapeGeometry(tape());
    expect(tapeOutline(g, 7)).toBe(tapeOutline(g, 7));
    expect(tapeOutline(g, 7)).not.toBe(tapeOutline(g, 8));
    expect(tapePattern(g, 'plain').d).toBe('');
    expect(tapePattern(g, 'stripes')).toMatchObject({ fill: true });
    expect(tapePattern(g, 'dots').d).toContain('a');
    expect(tapePattern(g, 'grid')).toMatchObject({ fill: false });
    expect(svgOf(tape({ pattern: 'stripes' }))).toContain('fill="#ffffff" fill-opacity="0.42"');
    expect(svgOf(tape({ pattern: 'grid' }))).toContain('stroke-opacity="0.55"');
  });
});

describe('peeking under a recall cover', () => {
  test('a double-click opens and closes it, without a document change', () => {
    const { editor, svg, pointer } = mount([tape({ cover: true })]);
    const node = () => svg.find('data-id', 'tp')[0] as FakeElement;
    const changes: unknown[] = [];
    editor.on('change', (e) => changes.push(e));
    const double = () => {
      pointer('pointerdown', 200, 100);
      pointer('pointerup', 200, 100);
      pointer('pointerdown', 200, 100);
      pointer('pointerup', 200, 100);
      pointer('dblclick', 200, 100);
      vi.advanceTimersByTime(20);
    };
    double();
    expect(node().hasAttribute('data-peek')).toBe(true);
    double();
    expect(node().hasAttribute('data-peek')).toBe(false);
    expect(changes).toEqual([]);
  });

  test('see-through tape does not peek', () => {
    const { svg, pointer } = mount([tape()]);
    pointer('pointerdown', 200, 100);
    pointer('pointerup', 200, 100);
    pointer('dblclick', 200, 100);
    vi.advanceTimersByTime(20);
    expect((svg.find('data-id', 'tp')[0] as FakeElement).hasAttribute('data-peek')).toBe(false);
  });

  test('in reading mode a single click peeks', () => {
    const { editor, svg, pointer } = mount(
      [tape({ cover: true, parentId: 'p1' })],
      [page('p1', 0)],
    );
    editor.enterReadingMode('p1');
    vi.advanceTimersByTime(20);
    pointer('pointerdown', 200, 100);
    pointer('pointerup', 200, 100);
    vi.advanceTimersByTime(20);
    expect((svg.find('data-id', 'tp')[0] as FakeElement).hasAttribute('data-peek')).toBe(true);
  });

  test('a cover made see-through, or gone, is closed', () => {
    const shown: string[][] = [];
    const peek = new CoverPeek({ setPeeked: (ids) => shown.push([...ids]) });
    const cover = tape({ cover: true });
    expect(peek.toggle(tape())).toBe(false);
    expect(peek.toggle(cover)).toBe(true);
    expect(peek.isOpen('tp')).toBe(true);
    peek.prune(docWith([cover]));
    expect(shown).toEqual([['tp']]);
    peek.prune(docWith([tape()]));
    expect(peek.isOpen('tp')).toBe(false);
    expect(shown.at(-1)).toEqual([]);
  });
});

describe('tape and stickers in exports', () => {
  test('a page export draws tape with its look, covers closed, and stickers', () => {
    const d = docWith(
      [
        tape({ parentId: 'p1', cover: true }),
        {
          id: 'st',
          type: 'sticker',
          name: 'sun',
          parentId: 'p1',
          x: 300,
          y: 300,
          width: 80,
          height: 80,
          rotation: 0,
          z: 1,
          locked: false,
        },
      ],
      [page('p1', 0)],
    );
    const [frame] = resolveScope(d, { scope: 'page', sheet: 'p1' });
    if (!frame) throw new Error('no frame');
    const svg = toSvgString(renderExportSvg(d, frame));
    expect(svg).toContain('data-tape="cover"');
    expect(svg).toContain('fill-opacity="1"');
    expect(svg).toContain('transform="translate(1.4 2.8)"');
    expect(svg).not.toContain('data-peek');
    expect(svg).toContain('data-sticker="sun"');
  });
});
