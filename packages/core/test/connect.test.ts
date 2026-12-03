// Connected blocks without the editor: which blocks can branch, where a new block goes (stacked
// under the last child on a side), the connector's bindings, look and stacking order, and that a
// block, its connector and their deletion are each one undo step.

import { describe, expect, test } from 'vitest';
import {
  createDocumentStore,
  type Document,
  type Element,
  type NoteElement,
  type ShapeElement,
} from '../src';
import { addConnected, connectBlocks, connectorLook } from '../src/connect/commands';
import { plusAt, plusPoints } from '../src/connect/handles';
import { previewNode } from '../src/connect/overlay';
import { canConnect, childBox, END_GAP, SIDE_GAP, STACK_GAP } from '../src/connect/placement';
import { BIND_GAP } from '../src/lines/attach';
import { syncLines } from '../src/lines/sync';
import { localBox } from '../src/model/geometry';
import { sceneOrder } from '../src/render/scene';
import { toSvgString } from '../src/render/svg';
import type { Frozen } from '../src/store';
import { rect, style } from './fixtures';

function doc(elements: Element[], extra: Partial<Document> = {}): Document {
  return {
    schemaVersion: 2,
    id: 'doc_connect',
    title: 'Connect',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
    ...extra,
  };
}

// A store that keeps attached lines on their blocks, as the editor's does.
const store = (elements: Element[], extra?: Partial<Document>) =>
  createDocumentStore(doc(elements, extra), { normalize: syncLines });

function note(id: string, x: number, y: number): NoteElement {
  return {
    id,
    type: 'note',
    parentId: null,
    x,
    y,
    rotation: 0,
    z: 0,
    locked: false,
    text: 'Idea',
    style,
    width: 160,
    minHeight: 120,
    color: '#ffe58f',
    padding: 14,
  };
}

const byId = (d: Frozen<Document>, id: string) =>
  d.elements.find((el) => el.id === id) as Frozen<ShapeElement>;

// Adds a block on `side` of `parent` in its own change; returns the new block and its line.
function add(
  s: ReturnType<typeof store>,
  parent: string,
  side: Parameters<typeof addConnected>[2],
) {
  let made: ReturnType<typeof addConnected> = null;
  s.change((draft) => {
    made = addConnected(draft, parent, side);
  });
  if (!made) throw new Error('nothing added');
  const { block, line } = made as { block: string; line: string };
  return { block: byId(s.document, block), line: byId(s.document, line) };
}

describe('which blocks can branch', () => {
  test('rectangles, ellipses, diamonds and sticky notes, unless locked or turned', () => {
    expect(canConnect(rect('a', 0, 0))).toBe(true);
    expect(canConnect({ ...rect('a', 0, 0), shape: 'ellipse' })).toBe(true);
    expect(canConnect({ ...rect('a', 0, 0), shape: 'diamond' })).toBe(true);
    expect(canConnect(note('n', 0, 0))).toBe(true);
    expect(canConnect({ ...rect('a', 0, 0), locked: true })).toBe(false);
    expect(canConnect({ ...rect('a', 0, 0), rotation: 15 })).toBe(false);
    expect(canConnect({ ...rect('a', 0, 0), shape: 'line' })).toBe(false);
    expect(canConnect({ ...rect('a', 0, 0), shape: 'star' })).toBe(false);
    expect(canConnect(null)).toBe(false);
  });

  test('the + buttons sit 24 screen px off each side, and none on a locked block', () => {
    const a = rect('a', 0, 0, 100, 60);
    expect(plusPoints(a, undefined, 1)).toEqual([
      { side: 'right', at: { x: 124, y: 30 } },
      { side: 'left', at: { x: -24, y: 30 } },
      { side: 'bottom', at: { x: 50, y: 84 } },
      { side: 'top', at: { x: 50, y: -24 } },
    ]);
    // Twice the zoom, half the world distance.
    expect(plusPoints(a, undefined, 2)[0]).toEqual({ side: 'right', at: { x: 112, y: 30 } });
    expect(plusAt(a, undefined, 1, { x: 130, y: 34 })).toBe('right');
    expect(plusAt(a, undefined, 1, { x: 140, y: 30 })).toBeNull();
    expect(plusPoints({ ...a, locked: true }, undefined, 1)).toEqual([]);
    expect(plusPoints({ ...a, rotation: 30 }, undefined, 1)).toEqual([]);
  });
});

describe('where a connected block goes', () => {
  test('beside the parent: 110 px to the right or left, 80 px below or above', () => {
    const d = doc([rect('a', 0, 0, 100, 60)]);
    const a = d.elements[0] as Element;
    const size = { width: 100, height: 60 };
    expect(childBox(d, a, 'right', size)).toEqual({ x: 100 + SIDE_GAP, y: 0, ...size });
    expect(childBox(d, a, 'left', size)).toEqual({ x: -SIDE_GAP - 100, y: 0, ...size });
    expect(childBox(d, a, 'bottom', size)).toEqual({ x: 0, y: 60 + END_GAP, ...size });
    expect(childBox(d, a, 'top', size)).toEqual({ x: 0, y: -END_GAP - 60, ...size });
    // A smaller block is centred on the parent's middle.
    expect(childBox(d, a, 'right', { width: 50, height: 20 })).toMatchObject({ x: 210, y: 20 });
  });

  test('the next one on a side stacks under (or beside) the last, 28 px apart', () => {
    const right = store([rect('a', 0, 0, 100, 60)]);
    const r = [1, 2, 3].map(() => add(right, 'a', 'right').block);
    expect(r.map((b) => [b.x, b.y])).toEqual([
      [210, 0],
      [210, 60 + STACK_GAP],
      [210, 2 * (60 + STACK_GAP)],
    ]);

    // Below: side by side, to the right of the last one.
    const below = store([rect('a', 0, 0, 100, 60)]);
    const b = [1, 2].map(() => add(below, 'a', 'bottom').block);
    expect(b.map((k) => [k.x, k.y])).toEqual([
      [0, 140],
      [100 + STACK_GAP, 140],
    ]);

    // Left and above stack the same way, lined up on their outer edge.
    const left = store([rect('a', 0, 0, 100, 60)]);
    const l = [1, 2].map(() => add(left, 'a', 'left').block);
    expect(l.map((k) => [k.x, k.y])).toEqual([
      [-210, 0],
      [-210, 88],
    ]);
    const above = store([rect('a', 0, 0, 100, 60)]);
    const u = [1, 2].map(() => add(above, 'a', 'top').block);
    expect(u.map((k) => [k.x, k.y])).toEqual([
      [0, -140],
      [128, -140],
    ]);
  });

  test('a block past two edges counts for both sides, so the next one never lands on it', () => {
    const s = store([rect('a', 0, 0, 100, 60)]);
    const right = [1, 2, 3].map(() => add(s, 'a', 'right').block);
    // The lower two right-hand blocks are also below the parent: the block below goes beside them.
    const down = add(s, 'a', 'bottom').block;
    expect([down.x, down.y]).toEqual([310 + STACK_GAP, 88]);
    const overlaps = (p: Frozen<Element>, q: Frozen<Element>) => {
      const a = localBox(p);
      const c = localBox(q);
      return (
        a.x < c.x + c.width && c.x < a.x + a.width && a.y < c.y + c.height && c.y < a.y + a.height
      );
    };
    for (const kid of right) expect(overlaps(kid, down)).toBe(false);
  });

  test('only blocks joined to the parent count, whichever end the line starts from', () => {
    const s = store([rect('a', 0, 0), rect('b', 300, 0), rect('loose', 210, 200)]);
    // b is joined with a line that starts on b; the loose block is not joined at all.
    s.change((draft) => connectBlocks(draft, 'b', 'a'));
    const kid = add(s, 'a', 'right').block;
    expect([kid.x, kid.y]).toEqual([300, 60 + STACK_GAP]);
  });

  test('a dropped block is centred where it was dropped, on the sheet there', () => {
    const sheet = {
      id: 'p1',
      name: 'Page 1',
      x: 400,
      y: 0,
      width: 800,
      height: 600,
      paper: { color: '#ffffff', template: 'blank' as const, spacing: 24, lineColor: '#ddd' },
      order: 0,
    };
    const s = store([rect('a', 0, 0)], { sheets: [sheet] });
    let block = '';
    s.change((draft) => {
      block = addConnected(draft, 'a', 'right', { x: 600, y: 100 })?.block ?? '';
    });
    expect(byId(s.document, block)).toMatchObject({ parentId: 'p1', x: 150, y: 70 });
  });
});

describe('the new block and its connector', () => {
  test('copies the parent: kind, colours, style and size, without words, lock, turn or group', () => {
    const parent: ShapeElement = {
      ...rect('a', 0, 0, 140, 80),
      shape: 'ellipse',
      stroke: '#e5484d',
      fill: '#ffe4e6',
      fillStyle: 'hachure',
      strokeStyle: 'hand',
      wobble: 2,
      groupId: 'g1',
      label: { text: 'Root', style: { ...style, font: 'Caveat' }, verticalAlign: 'middle' },
    };
    const s = store([parent]);
    const { block } = add(s, 'a', 'right');
    expect(block).toMatchObject({
      type: 'shape',
      shape: 'ellipse',
      width: 140,
      height: 80,
      stroke: '#e5484d',
      fill: '#ffe4e6',
      fillStyle: 'hachure',
      strokeStyle: 'hand',
      wobble: 2,
      locked: false,
      rotation: 0,
      label: { text: '', style: { font: 'Caveat' } },
    });
    expect(block.id).not.toBe('a');
    expect(block.groupId).toBeUndefined();
  });

  test('a sticky note gets an empty note of the same colour and size', () => {
    const s = store([note('n', 0, 0)]);
    const { block } = add(s, 'n', 'right');
    expect(block).toMatchObject({ type: 'note', text: '', color: '#ffe58f', width: 160 });
    expect(block.x).toBe(160 + SIDE_GAP);
    // Centred on the parent's middle: the empty note is as tall as the parent here.
    expect(localBox(block).height).toBe(localBox(byId(s.document, 'n')).height);
  });

  test('the connector is an S-curve without an arrowhead, attached to both blocks', () => {
    const s = store([{ ...rect('a', 0, 0, 100, 60), stroke: '#2f6fd6', strokeStyle: 'hand' }]);
    const { block, line } = add(s, 'a', 'right');
    expect(line).toMatchObject({
      type: 'shape',
      shape: 'line',
      route: 'smooth',
      stroke: '#2f6fd6',
      strokeStyle: 'hand',
      startBinding: { elementId: 'a' },
      endBinding: { elementId: block.id },
      axis: 'x',
    });
    expect(line.label).toBeUndefined();
    expect(line.strokeDash).toBeUndefined();
    // From the parent's right edge to the child's left edge, a few px out.
    expect([line.x, line.y]).toEqual([100 + BIND_GAP, 30]);
    expect([line.x + line.width, line.y + line.height]).toEqual([210 - BIND_GAP, 30]);
  });

  test("a note's connector takes the automatic ink", () => {
    expect(connectorLook(note('n', 0, 0))).toMatchObject({
      stroke: 'auto',
      strokeStyle: 'neat',
      route: 'smooth',
    });
  });

  test('the connector is drawn under both blocks', () => {
    const s = store([
      { ...rect('a', 0, 0), z: 3 },
      { ...rect('other', 0, 300), z: 5 },
    ]);
    const { block, line } = add(s, 'a', 'right');
    const order = sceneOrder(s.document).loose.map((el) => el.id);
    expect(order.indexOf(line.id)).toBeLessThan(order.indexOf('a'));
    expect(order.indexOf(line.id)).toBeLessThan(order.indexOf(block.id));
    // The new block goes on top of everything.
    expect(order.at(-1)).toBe(block.id);
  });

  test('joining two blocks puts the connector under the lower one', () => {
    const s = store([
      { ...rect('a', 0, 0), z: 4 },
      { ...rect('b', 300, 0), z: 2 },
    ]);
    let id = '';
    s.change((draft) => {
      id = connectBlocks(draft, 'a', 'b') ?? '';
    });
    expect(byId(s.document, id).z).toBe(1);
    expect(byId(s.document, id)).toMatchObject({
      startBinding: { elementId: 'a' },
      endBinding: { elementId: 'b' },
    });
    // Not to itself, nor to a line.
    s.change((draft) => {
      expect(connectBlocks(draft, 'a', 'a')).toBeNull();
      expect(connectBlocks(draft, 'a', id)).toBeNull();
    });
  });

  test('nothing is added to a locked or turned block', () => {
    const s = store([
      { ...rect('a', 0, 0), locked: true },
      { ...rect('b', 0, 200), rotation: 20 },
    ]);
    s.change((draft) => {
      expect(addConnected(draft, 'a', 'right')).toBeNull();
      expect(addConnected(draft, 'b', 'right')).toBeNull();
      expect(addConnected(draft, 'missing', 'right')).toBeNull();
    });
    expect(s.document.elements).toHaveLength(2);
  });
});

describe('undo', () => {
  test('the block and its connector are one undo step', () => {
    const s = store([rect('a', 0, 0)]);
    add(s, 'a', 'right');
    expect(s.document.elements).toHaveLength(3);
    s.undo();
    expect(s.document.elements.map((el) => el.id)).toEqual(['a']);
    expect(s.canUndo).toBe(false);
  });

  test('deleting the middle of a chain takes both its connectors; one undo brings all back', () => {
    const s = store([rect('a', 0, 0)]);
    const b = add(s, 'a', 'right').block;
    const c = add(s, b.id, 'right').block;
    expect(s.document.elements).toHaveLength(5);
    const before = s.document;
    s.change((draft) => draft.removeElements([b.id]));
    expect(s.document.elements.map((el) => el.id)).toEqual(['a', c.id]);
    s.undo();
    expect(s.document).toBe(before);
  });
});

describe('the drag preview', () => {
  test('runs from the block to the pointer, or to the block it will join', () => {
    const d = doc([rect('a', 0, 0, 100, 60), rect('b', 300, 0, 100, 60)]);
    const free = previewNode(d, { from: 'a', at: { x: 250, y: 150 } }, 1);
    expect(free && toSvgString(free)).toMatch(/data-connect-preview="" d="M106 30C/);
    const joined = previewNode(d, { from: 'a', to: 'b', at: { x: 350, y: 30 } }, 1);
    expect(joined && toSvgString(joined)).toMatch(/d="M106 30C.* 294 30"/);
    expect(previewNode(d, { from: 'gone', at: { x: 0, y: 0 } }, 1)).toBeNull();
  });
});
