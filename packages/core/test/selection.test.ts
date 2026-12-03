import { describe, expect, test } from 'vitest';
import {
  createDocumentStore,
  type Document,
  type Element,
  type ShapeElement,
  type TextElement,
} from '../src';
import {
  cornersOf,
  localBox,
  normalizeAngle,
  rotatePoint,
  toLocal,
  worldBox,
} from '../src/model/geometry';
import { sheetOrigins } from '../src/pages';
import { SpatialIndex } from '../src/render/spatial';
import { toSvgString } from '../src/render/svg';
import {
  deleteElements,
  duplicateElements,
  moveElements,
  reparent,
  setLocked,
  withGroups,
} from '../src/selection/commands';
import { elementsInBox, hitTest } from '../src/selection/hit';
import { renderOverlay } from '../src/selection/overlay';
import {
  bestAlign,
  guidesFor,
  linesOf,
  SHEET_MARGIN,
  type SnapTarget,
  snapBox,
} from '../src/selection/snap';
import {
  applyResize,
  cursorFor,
  handleAt,
  handlePoints,
  handlesOf,
  rotateTo,
} from '../src/selection/transform';
import type { Frozen } from '../src/store';
import { line, rect, style, table } from './fixtures';

function doc(elements: Element[], extra: Partial<Document> = {}): Frozen<Document> {
  return {
    schemaVersion: 2,
    id: 'doc_t',
    title: 'Test',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
    ...extra,
  } as Frozen<Document>;
}

function indexed(d: Frozen<Document>): SpatialIndex {
  const index = new SpatialIndex();
  index.sync(d.elements, sheetOrigins(d));
  return index;
}

const sheet = (id: string, x: number, y: number) => ({
  id,
  name: id,
  x,
  y,
  width: 400,
  height: 300,
  paper: { color: '#fff', template: 'blank' as const, spacing: 24, lineColor: '#eee' },
  order: 0,
});

const text = (id: string, x: number, y: number): TextElement => ({
  id,
  type: 'text',
  parentId: null,
  x,
  y,
  rotation: 0,
  z: 0,
  locked: false,
  text: 'Hello',
  style,
  width: 100,
  autoWidth: false,
});

describe('geometry', () => {
  test('rotatePoint turns clockwise on screen, as SVG rotate', () => {
    const p = rotatePoint({ x: 10, y: 0 }, { x: 0, y: 0 }, 90);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(10);
  });

  test('normalizeAngle keeps rotation in −180..180', () => {
    expect(normalizeAngle(190)).toBe(-170);
    expect(normalizeAngle(-190)).toBe(170);
    expect(normalizeAngle(360)).toBe(0);
    expect(normalizeAngle(45.004)).toBe(45);
    expect(normalizeAngle(-0.001)).toBe(0);
  });

  test('a turned block: world box is its bounding box; toLocal undoes the turn', () => {
    const r = { ...rect('r', 0, 0, 100, 100), rotation: 45 };
    const box = worldBox(r, undefined);
    expect(box.width).toBeCloseTo(100 * Math.SQRT2);
    expect(box.x).toBeCloseTo(50 - 50 * Math.SQRT2);
    // The top corner of the diamond is the box's top-left corner turned.
    const top = cornersOf(r, undefined)[0];
    expect(toLocal(r, undefined, top as { x: number; y: number }).x).toBeCloseTo(0);
    // On a sheet, the sheet's drawn corner is added.
    expect(worldBox(rect('s', 10, 20), { x: 100, y: 200 })).toMatchObject({ x: 110, y: 220 });
  });

  test('lines, ink and tape do not turn; blocks and box shapes do', () => {
    const arrow = { ...line('a', 0, 0, 100, 0), rotation: 30 };
    // The box takes in the arrowhead and the stroke, not a turn.
    expect(worldBox(arrow, undefined)).toEqual(worldBox({ ...arrow, rotation: 0 }, undefined));
    expect(worldBox(arrow, undefined)).toMatchObject({ x: -3, width: 106 });
    expect(handlesOf({ ...rect('r', 0, 0), rotation: 10 })).toContain('rotate');
    expect(handlesOf(arrow)).toEqual(['start', 'end', 'bend']);
    expect(handlesOf({ ...arrow, route: 'smooth' })).toEqual(['start', 'end']);
  });
});

describe('hit testing', () => {
  test('a click takes the topmost element: higher z, and loose elements over sheets', () => {
    const below = { ...rect('below', 0, 0), z: 1 };
    const above = { ...rect('above', 20, 20), z: 2 };
    const d = doc([above, below]);
    expect(hitTest(d, indexed(d), { x: 50, y: 50 }, 6)?.id).toBe('above');
    expect(hitTest(d, indexed(d), { x: 5, y: 5 }, 6)?.id).toBe('below');
    expect(hitTest(d, indexed(d), { x: 300, y: 300 }, 6)).toBeNull();

    const onSheet = { ...rect('onSheet', 0, 0), parentId: 'sh', z: 99 };
    const loose = { ...rect('loose', 0, 0), z: 0 };
    const d2 = doc([loose, onSheet], { sheets: [sheet('sh', 0, 0)] });
    expect(hitTest(d2, indexed(d2), { x: 10, y: 10 }, 6)?.id).toBe('loose');
  });

  test('a turned block is tested in its own frame', () => {
    const r = { ...rect('r', 0, 0, 200, 20), rotation: 90 };
    const d = doc([r]);
    // Turned upright around (100, 10): it now covers x 90..110, y -90..110.
    expect(hitTest(d, indexed(d), { x: 100, y: -80 }, 2)?.id).toBe('r');
    // Inside its unrotated box but outside the turned one.
    expect(hitTest(d, indexed(d), { x: 10, y: 10 }, 2)).toBeNull();
  });

  test('elements on a sheet are hit where the sheet is drawn', () => {
    const r = { ...rect('r', 10, 10), parentId: 'sh' };
    const d = doc([r], { sheets: [sheet('sh', 500, 500)] });
    expect(hitTest(d, indexed(d), { x: 520, y: 520 }, 6)?.id).toBe('r');
    expect(hitTest(d, indexed(d), { x: 20, y: 20 }, 6)).toBeNull();
  });

  test('a line is hit near its stroke only', () => {
    const l = line('l', 0, 0, 100, 100);
    const d = doc([l]);
    expect(hitTest(d, indexed(d), { x: 52, y: 48 }, 6)?.id).toBe('l');
    expect(hitTest(d, indexed(d), { x: 80, y: 10 }, 6)).toBeNull();
  });

  test('a selection box takes what its world box overlaps, turned blocks by their bounds', () => {
    const a = rect('a', 0, 0, 100, 100);
    const b = rect('b', 300, 0, 100, 100);
    const turned = { ...rect('t', 0, 300, 100, 100), rotation: 45 };
    const d = doc([a, b, turned]);
    const index = indexed(d);
    expect(elementsInBox(d, index, { x: 50, y: 50, width: 10, height: 10 })).toEqual(['a']);
    expect(elementsInBox(d, index, { x: 90, y: -10, width: 200, height: 20 })).toEqual(['a']);
    expect(elementsInBox(d, index, { x: 90, y: -10, width: 230, height: 20 })).toEqual(['a', 'b']);
    // The turned square's bounding box reaches about 20.7 px left of its own box.
    expect(elementsInBox(d, index, { x: -15, y: 300, width: 5, height: 5 })).toEqual(['t']);
  });

  test('groups are selected together', () => {
    const els = [
      { ...rect('a', 0, 0), groupId: 'g' },
      { ...rect('b', 0, 0), groupId: 'g' },
      rect('c', 0, 0),
    ];
    expect(withGroups(els, ['a']).sort()).toEqual(['a', 'b']);
    expect(withGroups(els, ['c'])).toEqual(['c']);
  });
});

describe('snapping', () => {
  const targets: SnapTarget[] = [{ x: 100, y: 100, width: 50, height: 40 }];

  test('a box snaps its nearest edge or centre to a target line within the threshold', () => {
    // Left edge at 103 is 3 from the target's left edge.
    expect(snapBox({ x: 103, y: 400, width: 10, height: 20 }, targets, 6).x).toEqual({
      axis: 'x',
      d: -3,
      value: 100,
    });
    // Centre 128 is 3 from the target's centre 125, closer than any edge.
    const centre = snapBox({ x: 118, y: 400, width: 20, height: 20 }, targets, 6).x;
    expect(centre).toEqual({ axis: 'x', d: -3, value: 125 });
    // Too far: no snap.
    expect(snapBox({ x: 160, y: 400, width: 20, height: 20 }, targets, 6).x).toBeNull();
    // Right edge 148 to the target's right edge 150.
    expect(snapBox({ x: 120, y: 400, width: 28, height: 20 }, targets, 6).x?.d).toBe(2);
  });

  test('the threshold is in world units, so the caller divides by the zoom', () => {
    expect(bestAlign([108], targets, 'x', 6)).toBeNull();
    expect(bestAlign([108], targets, 'x', 6 / 0.5)?.value).toBe(100);
  });

  test('sheets offer their margins as well', () => {
    const page = { x: 0, y: 0, width: 400, height: 300, sheet: true };
    expect(linesOf(page, 'x')).toEqual([0, 200, 400, SHEET_MARGIN, 400 - SHEET_MARGIN]);
    expect(bestAlign([66], [page], 'x', 6)?.value).toBe(SHEET_MARGIN);
  });

  test('a guide runs through the box and every target on that line, with marks', () => {
    const others: SnapTarget[] = [
      { x: 100, y: 0, width: 50, height: 40 },
      { x: 60, y: 200, width: 40, height: 40 }, // its right edge is on 100 too
      { x: 300, y: 0, width: 10, height: 10 },
    ];
    const box = { x: 100, y: 100, width: 30, height: 30 };
    const [guide] = guidesFor(box, others, [{ axis: 'x', d: 0, value: 100 }, null]);
    expect(guide).toEqual({
      axis: 'x',
      at: 100,
      from: 0,
      to: 240,
      marks: [100, 130, 0, 40, 200, 240],
    });
  });
});

describe('handles', () => {
  test('which handles each kind of element gets', () => {
    expect(handlesOf(rect('r', 0, 0))).toEqual([
      'nw',
      'n',
      'ne',
      'e',
      'se',
      's',
      'sw',
      'w',
      'rotate',
    ]);
    expect(handlesOf(text('t', 0, 0))).toEqual(['nw', 'ne', 'e', 'se', 'sw', 'w', 'rotate']);
    expect(handlesOf(table('tb', 0, 0))).toEqual(['w', 'e', 'rotate']);
    expect(handlesOf({ ...rect('r', 0, 0), locked: true })).toEqual([]);
  });

  test('handles keep their screen distance at any zoom and turn with the block', () => {
    const r = rect('r', 0, 0, 100, 60);
    const at = (zoom: number) =>
      handlePoints(r, undefined, zoom).find((h) => h.handle === 'rotate')?.at;
    expect(at(1)).toEqual({ x: 120, y: -20 });
    expect(at(2)).toEqual({ x: 110, y: -10 });
    const turned = { ...r, rotation: 90 };
    const se = handlePoints(turned, undefined, 1).find((h) => h.handle === 'se')?.at;
    // (104, 64) turned 90° around (50, 30).
    expect(se?.x).toBeCloseTo(16);
    expect(se?.y).toBeCloseTo(84);
    expect(handleAt(turned, undefined, 1, { x: 18, y: 80 })).toBe('se');
    expect(cursorFor('e')).toBe('ew-resize');
    expect(cursorFor('e', 90)).toBe('ns-resize');
  });
});

describe('resize and rotate', () => {
  const resize = (
    el: Element,
    handle: Parameters<typeof applyResize>[2],
    dx: number,
    dy: number,
    shift = false,
  ) => {
    const copy = structuredClone(el);
    applyResize(copy, el, handle, dx, dy, { shift });
    return copy;
  };

  test('a shape resizes from the dragged side; the opposite side stays', () => {
    expect(resize(rect('r', 0, 0, 100, 60), 'se', 20, 10)).toMatchObject({
      x: 0,
      y: 0,
      width: 120,
      height: 70,
    });
    expect(resize(rect('r', 0, 0, 100, 60), 'nw', 20, 10)).toMatchObject({
      x: 20,
      y: 10,
      width: 80,
      height: 50,
    });
    expect(resize(rect('r', 0, 0, 100, 60), 'w', 200, 0)).toMatchObject({ x: 88, width: 12 });
    expect(resize(rect('r', 0, 0, 100, 60), 'se', 20, 0, true)).toMatchObject({
      width: 120,
      height: 120,
    });
  });

  test('a turned block resizes in its own frame; the far corner stays on screen', () => {
    const r = { ...rect('r', 0, 0, 100, 60), rotation: 30 };
    const before = cornersOf(r, undefined)[0] as { x: number; y: number };
    // Drag the se handle 40 px along the block's own x axis.
    const along = rotatePoint({ x: 40, y: 0 }, { x: 0, y: 0 }, 30);
    const after = resize(r, 'se', along.x, along.y);
    expect(after.type === 'shape' && after.width).toBeCloseTo(140);
    expect(after.type === 'shape' && after.height).toBeCloseTo(60);
    const nw = cornersOf(after, undefined)[0] as { x: number; y: number };
    expect(nw.x).toBeCloseTo(before.x);
    expect(nw.y).toBeCloseTo(before.y);
  });

  test('text corners scale the font; text sides change the width', () => {
    const t = text('t', 0, 0);
    const bigger = resize(t, 'se', 100, 0) as TextElement;
    expect(bigger.style.fontSize).toBe(40);
    expect(bigger.width).toBe(200);
    // A box that follows its text is as wide as its text: the side drags from there.
    const auto = { ...t, autoWidth: true };
    const wider = resize(auto, 'e', 50, 0) as TextElement;
    expect(wider).toMatchObject({ width: localBox(auto).width + 50, autoWidth: false });
  });

  test('a table scales its columns; a sticker keeps its proportions', () => {
    const tb = resize(table('tb', 0, 0), 'e', 100, 0);
    expect(tb.type === 'table' && tb.colWidths).toEqual([180, 120]);
    const sticker: Element = {
      id: 's',
      type: 'sticker',
      name: 'Star',
      parentId: null,
      x: 0,
      y: 0,
      rotation: 0,
      z: 0,
      locked: false,
      width: 100,
      height: 50,
    };
    expect(resize(sticker, 'se', 100, 0)).toMatchObject({ width: 200, height: 100 });
  });

  test('a line end moves on its own, lets go of its block, and turns in 45° steps with Shift', () => {
    const l: ShapeElement = {
      ...line('l', 0, 0, 100, 0),
      startBinding: { elementId: 'a' },
      endBinding: { elementId: 'b' },
    };
    const moved = resize(l, 'end', 0, 50) as ShapeElement;
    expect(moved).toMatchObject({ x: 0, y: 0, width: 100, height: 50 });
    expect(moved.endBinding).toBeUndefined();
    expect(moved.startBinding).toEqual({ elementId: 'a' });
    const stepped = resize(l, 'end', 0, 40, true) as ShapeElement;
    expect(stepped.height).toBeCloseTo(0);
    expect(stepped.width).toBeCloseTo(Math.hypot(100, 40));
  });

  test('resize snaps the moving edge through the snap callback', () => {
    const copy = structuredClone(rect('r', 0, 0, 100, 60));
    applyResize(copy, rect('r', 0, 0, 100, 60), 'e', 17, 0, {
      shift: false,
      snap: (x, y) => ({ x: x === null ? null : 120, y }),
    });
    expect(copy.width).toBe(120);
  });

  test('rotation pulls to straight angles within 4°, steps by 15° with Shift, stays in range', () => {
    const deg = Math.PI / 180;
    expect(rotateTo(0, 0, 3 * deg, false)).toBe(0);
    expect(rotateTo(0, 0, 5 * deg, false)).toBe(5);
    expect(rotateTo(0, 0, 88 * deg, false)).toBe(90);
    expect(rotateTo(0, 0, 22 * deg, true)).toBe(15);
    expect(rotateTo(0, 0, 23 * deg, true)).toBe(30);
    expect(rotateTo(170, 0, 30 * deg, false)).toBe(-160);
  });
});

describe('commands', () => {
  const store = (elements: Element[], extra: Partial<Document> = {}) =>
    createDocumentStore(doc(elements, extra) as Document);

  test('duplicate: new ids, offset copies on top, lines stay attached only to copied blocks', () => {
    const s = store([
      { ...rect('a', 0, 0), z: 3 },
      { ...rect('b', 200, 0), z: 1 },
      {
        ...line('l', 100, 30, 200, 30),
        z: 2,
        startBinding: { elementId: 'a' },
        endBinding: { elementId: 'b' },
      },
      { ...rect('c', 0, 200), z: 5, groupId: 'g1' },
    ]);
    let copies: string[] = [];
    s.change((draft) => {
      copies = duplicateElements(draft, ['a', 'l', 'c']);
    });
    expect(copies).toHaveLength(3);
    const byId = new Map(s.document.elements.map((el) => [el.id, el]));
    const [ca, cl, cc] = copies.map((id) => byId.get(id)) as Frozen<Element>[];
    for (const id of copies) {
      expect(id).toMatch(/^el_[0-9a-z]{12}$/);
      expect(['a', 'b', 'l', 'c']).not.toContain(id);
    }
    expect(ca).toMatchObject({ x: 16, y: 16 });
    // On top of everything, in their old stacking order: line (2) < a (3) < c (5).
    expect([cl?.z, ca?.z, cc?.z]).toEqual([6, 7, 8]);
    const copiedLine = cl as Frozen<ShapeElement>;
    expect(copiedLine.startBinding).toEqual({ elementId: ca?.id });
    expect(copiedLine.endBinding).toBeUndefined();
    expect(cc?.groupId).toMatch(/^g_/);
    expect(cc?.groupId).not.toBe('g1');
    // The originals did not change.
    expect(byId.get('l')).toMatchObject({
      startBinding: { elementId: 'a' },
      endBinding: { elementId: 'b' },
    });
  });

  test('a line duplicated on its own keeps no bindings', () => {
    const s = store([
      rect('a', 0, 0),
      { ...line('l', 0, 0, 50, 0), startBinding: { elementId: 'a' } },
    ]);
    let copies: string[] = [];
    s.change((draft) => {
      copies = duplicateElements(draft, ['l']);
    });
    const copy = s.document.elements.find((el) => el.id === copies[0]) as Frozen<ShapeElement>;
    expect(copy.startBinding).toBeUndefined();
  });

  test('delete removes attached lines and keeps locked elements', () => {
    const s = store([
      rect('a', 0, 0),
      { ...rect('locked', 0, 0), locked: true },
      { ...line('l', 0, 0, 50, 0), startBinding: { elementId: 'a' } },
    ]);
    let removed: string[] = [];
    s.change((draft) => {
      removed = deleteElements(draft, ['a', 'locked']);
    });
    expect(removed.sort()).toEqual(['a', 'l']);
    expect(s.document.elements.map((el) => el.id)).toEqual(['locked']);
  });

  test('move skips locked elements and a line moved alone lets go of its blocks', () => {
    const s = store([
      rect('a', 0, 0),
      { ...rect('locked', 300, 0), locked: true },
      {
        ...line('l', 0, 0, 50, 0),
        startBinding: { elementId: 'a' },
        endBinding: { elementId: 'locked' },
      },
    ]);
    s.change((draft) => moveElements(draft, ['l', 'a', 'locked'], 10, 5));
    const [a, locked, l] = s.document.elements as Frozen<ShapeElement>[];
    expect(a).toMatchObject({ x: 10, y: 5 });
    expect(locked).toMatchObject({ x: 300, y: 0 });
    // It kept the ends its blocks gave it (a's right side to locked's left, 6 px out), moved.
    expect(l).toMatchObject({ x: 116, y: 35, width: 188, height: 0 });
    expect(l?.startBinding).toEqual({ elementId: 'a' });
    expect(l?.endBinding).toBeUndefined();
  });

  test('lock and unlock', () => {
    const s = store([rect('a', 0, 0)]);
    expect(s.change((draft) => setLocked(draft, ['a'], true))).toBe(true);
    expect(s.document.elements[0]?.locked).toBe(true);
    expect(s.change((draft) => setLocked(draft, ['a'], true))).toBe(false);
  });

  test('a block dropped on a sheet moves into it, keeping its place on screen', () => {
    const s = store(
      [{ ...rect('a', 510, 520, 20, 20) }, { ...rect('on', 0, 0), parentId: 'sh', z: 4 }],
      {
        sheets: [sheet('sh', 500, 500)],
      },
    );
    s.change((draft) => reparent(draft, ['a']));
    expect(s.document.elements[0]).toMatchObject({ parentId: 'sh', x: 10, y: 20, z: 5 });
    // Dragged off the sheet: back on the canvas.
    s.change((draft) => {
      draft.updateElement('a', (el) => {
        el.x = -200;
      });
      reparent(draft, ['a']);
    });
    expect(s.document.elements[0]).toMatchObject({ parentId: null, x: 300, y: 520 });
  });
});

describe('store.discard', () => {
  const moveTo = (s: ReturnType<typeof createDocumentStore>, x: number, key: string) =>
    s.change(
      (draft) => {
        draft.updateElement('a', (el) => {
          el.x = x;
        });
      },
      { key },
    );

  test('takes back an open run without leaving an undo step', () => {
    const s = createDocumentStore(doc([rect('a', 0, 0)]) as Document);
    moveTo(s, 5, 'before');
    moveTo(s, 10, 'drag');
    moveTo(s, 20, 'drag');
    expect(s.discard('other')).toBe(false);
    expect(s.discard('drag')).toBe(true);
    expect(s.document.elements[0]?.x).toBe(5);
    expect(s.canRedo).toBe(false);
    expect(s.undo()).toBe(true);
    expect(s.document.elements[0]?.x).toBe(0);
    expect(s.undo()).toBe(false);
  });

  test('does nothing once the run has ended', () => {
    const s = createDocumentStore(doc([rect('a', 0, 0)]) as Document);
    moveTo(s, 10, 'drag');
    s.undo();
    s.redo();
    expect(s.discard('drag')).toBe(false);
    expect(s.document.elements[0]?.x).toBe(10);
  });
});

describe('overlay', () => {
  const t = (key: string, params: Record<string, string | number> = {}) =>
    key === 'selection.angle' ? `${params.angle}°` : key;

  test('outlines the selection, handles for one element, sizes divided by the zoom', () => {
    const d = doc([rect('a', 0, 0, 100, 60), { ...rect('locked', 200, 0), locked: true }]);
    const one = renderOverlay({ doc: d, ids: ['a'], zoom: 2, tool: {} }, t)
      .map(toSvgString)
      .join('');
    expect(one).toContain('data-selected="a"');
    expect(one).toContain('data-handle="rotate"');
    expect(one).toContain('stroke-width="0.75"');
    const both = renderOverlay({ doc: d, ids: ['a', 'locked'], zoom: 1, tool: {} }, t)
      .map(toSvgString)
      .join('');
    expect(both).not.toContain('data-handle');
    expect(both).toMatch(/data-selected="locked"[^>]*stroke-dasharray/);
  });

  test('shows the angle while turning and hides handles while moving', () => {
    const d = doc([{ ...rect('a', 0, 0), rotation: -45 }]);
    const turning = renderOverlay(
      { doc: d, ids: ['a'], zoom: 1, tool: { mode: 'rotate', target: 'a' } },
      t,
    )
      .map(toSvgString)
      .join('');
    expect(turning).toContain('data-angle="-45"');
    expect(turning).toContain('>-45°</text>');
    expect(turning).toContain('<polygon');
    const moving = renderOverlay({ doc: d, ids: ['a'], zoom: 1, tool: { mode: 'move' } }, t);
    expect(moving.map(toSvgString).join('')).not.toContain('data-handle');
  });

  test('a text box is as tall as its lines and, at a fixed width, as wide as it', () => {
    expect(localBox(text('t', 5, 6))).toEqual({ x: 5, y: 6, width: 100, height: 26 });
  });
});
