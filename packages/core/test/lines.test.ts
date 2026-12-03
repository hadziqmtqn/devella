// Lines and arrows without the editor: routes, where attached ends sit (turned blocks and table
// rows too), keeping them on their blocks after every change, labels, and the commands.

import { describe, expect, test } from 'vitest';
import {
  type Binding,
  createDocumentStore,
  type Document,
  type Element,
  localBox,
  resetTextLayouts,
  type ShapeElement,
  worldBox,
} from '../src';
import { BIND_GAP, edgePoint, resolveEnds } from '../src/lines/attach';
import { lineBox } from '../src/lines/box';
import { addLine, DEFAULT_LINE, lineDefaults, updateLines } from '../src/lines/commands';
import { hitsLine } from '../src/lines/hit';
import { DEFAULT_LINE_LABEL_STYLE, lineLabelLayout } from '../src/lines/label';
import {
  bendFor,
  halfway,
  lineGeometry,
  lineMidpoint,
  linePolyline,
  smoothControls,
} from '../src/lines/route';
import { documentScene, syncLines } from '../src/lines/sync';
import { type Point, toLocal } from '../src/model/geometry';
import { SceneView } from '../src/render/view';
import { moveElements } from '../src/selection/commands';
import type { Frozen } from '../src/store';
import { deleteRow, insertRow } from '../src/table/commands';
import { rowBox } from '../src/table/layout';
import { FakeDocument } from './fake-dom';
import { line, rect, table } from './fixtures';

function doc(elements: Element[]): Document {
  return {
    schemaVersion: 2,
    id: 'doc_lines',
    title: 'Lines',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
}

// A store that keeps attached lines on their blocks, as the editor's does.
const store = (elements: Element[]) => createDocumentStore(doc(elements), { normalize: syncLines });

const byId = (d: Frozen<Document>, id: string) =>
  d.elements.find((el) => el.id === id) as Frozen<ShapeElement>;

const ends = (el: Frozen<ShapeElement>) => ({
  start: { x: el.x, y: el.y },
  end: { x: el.x + el.width, y: el.y + el.height },
});

const tied = (
  id: string,
  from: string | Binding,
  to: string | Binding,
  extra: Partial<ShapeElement> = {},
): ShapeElement => ({
  ...line(id, 0, 0, 10, 10),
  startBinding: typeof from === 'string' ? { elementId: from } : from,
  endBinding: typeof to === 'string' ? { elementId: to } : to,
  ...extra,
});

describe('routes', () => {
  test('straight, curve, elbow and S-curve paths and their bend handle', () => {
    const base = line('l', 0, 0, 100, 0);
    expect(lineGeometry(base)).toMatchObject({ route: 'straight', handle: { x: 50, y: 0 } });
    expect(linePolyline(base)).toHaveLength(2);

    const curve = lineGeometry({ ...base, route: 'curve', bend: 20 });
    expect(curve).toMatchObject({ control: { x: 50, y: 40 }, handle: { x: 50, y: 20 } });
    // The handle is on the curve, half-way along it.
    const mid = lineMidpoint({ ...base, route: 'curve', bend: 20 });
    expect(mid.x).toBeCloseTo(50);
    expect(mid.y).toBeCloseTo(20);

    const elbow = { ...line('e', 0, 0, 200, 100), route: 'elbow' as const, bend: 10 };
    expect(lineGeometry(elbow)).toMatchObject({
      points: [
        { x: 0, y: 0 },
        { x: 110, y: 0 },
        { x: 110, y: 100 },
        { x: 200, y: 100 },
      ],
      handle: { x: 110, y: 50 },
    });
    // An attached elbow keeps the axis its blocks gave it.
    expect(lineGeometry({ ...elbow, axis: 'y' })).toMatchObject({
      points: [
        { x: 0, y: 0 },
        { x: 0, y: 60 },
        { x: 200, y: 60 },
        { x: 200, y: 100 },
      ],
      handle: { x: 100, y: 60 },
    });

    // An S-curve leaves and arrives flat: controls 60% along the main axis, at least 14 px.
    expect(smoothControls({ x: 0, y: 0 }, { x: 200, y: 100 }, true)).toEqual([
      { x: 120, y: 0 },
      { x: 80, y: 100 },
    ]);
    expect(smoothControls({ x: 0, y: 0 }, { x: 10, y: 100 }, true)[0]).toEqual({ x: 14, y: 0 });
  });

  test('the label goes half-way along the path, by length', () => {
    expect(
      halfway([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ]),
    ).toEqual({ x: 100, y: 0 });
    const elbow = { ...line('e', 0, 0, 100, 300), route: 'elbow' as const, axis: 'x' as const };
    // 50 + 300 + 50 long: half-way is the middle of the vertical leg.
    expect(lineMidpoint(elbow)).toEqual({ x: 50, y: 150 });
  });

  test('dragging the bend handle bends a line, and snaps back near the line', () => {
    const straight = line('l', 0, 0, 100, 0);
    expect(bendFor(straight, { x: 50, y: 30 }, 6)).toEqual({ route: 'curve', bend: 30 });
    expect(bendFor(straight, { x: 50, y: 4 }, 6)).toEqual({ route: 'straight', bend: 0 });
    // A curve dragged flat stays a curve.
    expect(bendFor({ ...straight, route: 'curve', bend: 30 }, { x: 50, y: 2 }, 6)).toEqual({
      route: 'curve',
      bend: 0,
    });
    const elbow = { ...line('e', 0, 0, 200, 100), route: 'elbow' as const };
    expect(bendFor(elbow, { x: 140, y: 0 }, 6)).toEqual({ route: 'elbow', bend: 40 });
    expect(bendFor({ ...straight, route: 'smooth' }, { x: 50, y: 30 }, 6)).toBeNull();
  });
});

describe('attached ends', () => {
  test('ends sit on the facing edges, BIND_GAP px out', () => {
    const s = store([rect('a', 0, 0), rect('b', 300, 0), tied('l', 'a', 'b')]);
    expect(ends(byId(s.document, 'l'))).toEqual({
      start: { x: 100 + BIND_GAP, y: 30 },
      end: { x: 300 - BIND_GAP, y: 30 },
    });
  });

  test('an ellipse and a diamond take ends on their own outline', () => {
    const ellipse = { ...rect('e', 0, 0, 100, 60), shape: 'ellipse' as const };
    const diamond = { ...rect('d', 300, 300, 100, 60), shape: 'diamond' as const };
    const s = store([ellipse, diamond, tied('l', 'e', 'd')]);
    const { start, end } = ends(byId(s.document, 'l'));
    expect(((start.x - 50) / 56) ** 2 + ((start.y - 30) / 36) ** 2).toBeCloseTo(1);
    expect(Math.abs(end.x - 350) / 56 + Math.abs(end.y - 330) / 36).toBeCloseTo(1);
  });

  test('a turned block takes ends on its true edge, not its bounding box', () => {
    const turned = { ...rect('a', 0, 0, 100, 60), rotation: 30 };
    const s = store([turned, rect('b', 400, 200), tied('l', 'a', 'b')]);
    const l = byId(s.document, 'l');
    const local = toLocal(turned, undefined, ends(l).start);
    // On the box grown by the gap, in the block's own frame.
    expect(Math.max(Math.abs(local.x - 50) / 56, Math.abs(local.y - 30) / 36)).toBeCloseTo(1);
    const bounds = worldBox(turned, undefined);
    expect(ends(l).start.x).toBeLessThan(bounds.x + bounds.width + BIND_GAP - 1);
  });

  test('moving, resizing or turning a block moves the ends attached to it, in one undo step', () => {
    const s = store([rect('a', 0, 0), rect('b', 300, 0), tied('l', 'a', 'b')]);
    s.change((draft) => moveElements(draft, ['b'], 0, 200));
    const moved = byId(s.document, 'l');
    // On b's outline (grown by the gap) where it faces a.
    const onB = (p: Point) => Math.max(Math.abs(p.x - 350) / 56, Math.abs(p.y - 230) / 36);
    expect(onB(ends(moved).end)).toBeCloseTo(1);
    expect(ends(moved).end.y).toBe(194);
    expect(s.canUndo).toBe(true);
    s.change((draft) => draft.updateElement('a', (el) => Object.assign(el, { width: 200 })));
    expect(byId(s.document, 'l').x).toBeGreaterThan(moved.x);
    s.change((draft) => draft.updateElement('b', (el) => Object.assign(el, { rotation: 45 })));
    const local = toLocal(byId(s.document, 'b'), undefined, ends(byId(s.document, 'l')).end);
    expect(Math.max(Math.abs(local.x - 350) / 56, Math.abs(local.y - 230) / 36)).toBeCloseTo(1);
    s.undo();
    s.undo();
    s.undo();
    expect(ends(byId(s.document, 'l')).end).toEqual({ x: 294, y: 30 });
  });

  test('lines whose blocks did not change are left as they are', () => {
    const s = store([rect('a', 0, 0), rect('b', 300, 0), rect('c', 0, 300), tied('l', 'a', 'b')]);
    const before = byId(s.document, 'l');
    s.change((draft) => moveElements(draft, ['c'], 10, 10));
    expect(byId(s.document, 'l')).toBe(before);
  });

  test('elbows and S-curves leave from facing sides, along the wider gap', () => {
    const across = store([
      rect('a', 0, 0),
      rect('b', 300, 20),
      tied('l', 'a', 'b', { route: 'elbow' }),
    ]);
    expect(byId(across.document, 'l')).toMatchObject({ x: 106, y: 30, width: 188, axis: 'x' });
    const down = store([
      rect('a', 0, 0),
      rect('b', 0, 300),
      tied('l', 'a', 'b', { route: 'smooth' }),
    ]);
    expect(ends(byId(down.document, 'l'))).toEqual({
      start: { x: 50, y: 66 },
      end: { x: 50, y: 294 },
    });
    expect(byId(down.document, 'l').axis).toBe('y');
    // Let go of both blocks, the axis goes too.
    down.change((draft) =>
      draft.updateElement('l', (el) => {
        if (el.type !== 'shape') return;
        delete el.startBinding;
        delete el.endBinding;
      }),
    );
    expect(byId(down.document, 'l').axis).toBeUndefined();
  });

  test('a curve aims both ends at its control point', () => {
    const s = store([
      rect('a', 0, 0),
      rect('b', 300, 0),
      tied('l', 'a', 'b', { route: 'curve', bend: 60 }),
    ]);
    const { start, end } = ends(byId(s.document, 'l'));
    // Bending down (the normal of a line to the right points down), both ends leave lower.
    expect(start.y).toBeGreaterThan(30);
    expect(end.y).toBeGreaterThan(30);
  });

  test('lines are drawn from their blocks even when the stored ends are stale', () => {
    const d = createDocumentStore(
      doc([rect('a', 0, 0), rect('b', 300, 0), tied('l', 'a', 'b')]),
    ).document;
    const resolved = resolveEnds(byId(d, 'l'), documentScene(d));
    expect(resolved?.start).toEqual({ x: 106, y: 30 });
    expect(edgePoint(byId(d, 'a'), undefined, { x: 50, y: -100 })).toEqual({ x: 50, y: -6 });
  });

  test('a line dragged on its own keeps the ends it was drawn with', () => {
    // Without the sync, the stored ends are stale: moving bakes the drawn ones first.
    const s = createDocumentStore(doc([rect('a', 0, 0), rect('b', 300, 0), tied('l', 'a', 'b')]));
    s.change((draft) => moveElements(draft, ['l'], 0, 50));
    const l = byId(s.document, 'l');
    expect(ends(l)).toEqual({ start: { x: 106, y: 80 }, end: { x: 294, y: 80 } });
    expect(l.startBinding).toBeUndefined();
    expect(l.endBinding).toBeUndefined();
  });
});

describe('table rows', () => {
  const mid = (el: Frozen<Element>, row: number) => {
    const box = rowBox(el as never, row);
    return box ? box.y + box.height / 2 : Number.NaN;
  };

  test('a tied end leaves from the side of its row that faces the other end', () => {
    const s = store([
      table('t1', 0, 0),
      table('t2', 400, 100),
      tied('l', { elementId: 't1', row: 2 }, { elementId: 't2', row: 1 }),
    ]);
    const d = s.document;
    expect(ends(byId(d, 'l'))).toEqual({
      start: { x: 200 + BIND_GAP, y: mid(byId(d, 't1'), 2) },
      end: { x: 400 - BIND_GAP, y: mid(byId(d, 't2'), 1) },
    });
  });

  test('inserting a row keeps the tie on the same row; deleting it lets go to the table', () => {
    const s = store([
      table('t1', 0, 0),
      table('t2', 400, 100),
      tied('l', { elementId: 't1', row: 2 }, { elementId: 't2', row: 1 }),
    ]);
    s.change((draft) => insertRow(draft, 't1', 1));
    s.change((draft) => insertRow(draft, 't2', 0));
    let d = s.document;
    let l = byId(d, 'l');
    expect(l.startBinding).toEqual({ elementId: 't1', row: 3 });
    expect(l.endBinding).toEqual({ elementId: 't2', row: 2 });
    expect(ends(l).start.y).toBe(mid(byId(d, 't1'), 3));
    expect(ends(l).end.y).toBe(mid(byId(d, 't2'), 2));

    s.change((draft) => deleteRow(draft, 't1', 3));
    d = s.document;
    l = byId(d, 'l');
    expect(l.startBinding).toEqual({ elementId: 't1' });
    // On the table's outline now, aimed at the row on the other table.
    const box = localBox(byId(d, 't1'));
    expect(ends(l).start.x).toBe(box.x + box.width + BIND_GAP);
  });

  test('a block at the other end faces the row; an elbow then runs along x', () => {
    const s = store([
      table('t', 0, 0),
      rect('b', 400, 300),
      tied('l', { elementId: 't', row: 1 }, 'b', { route: 'elbow' }),
    ]);
    const l = byId(s.document, 'l');
    expect(l.axis).toBe('x');
    expect(ends(l).end).toEqual({ x: 400 - BIND_GAP, y: 330 });
  });

  test('a turned table takes ends at its outline', () => {
    const s = store([
      { ...table('t', 0, 0), rotation: 20 },
      rect('b', 400, 0),
      tied('l', { elementId: 't', row: 1 }, 'b'),
    ]);
    const t = byId(s.document, 't');
    const local = toLocal(t, undefined, ends(byId(s.document, 'l')).start);
    const box = localBox(t);
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    expect(
      Math.max(
        Math.abs(local.x - cx) / (box.width / 2 + BIND_GAP),
        Math.abs(local.y - cy) / (box.height / 2 + BIND_GAP),
      ),
    ).toBeCloseTo(1);
  });
});

describe('labels', () => {
  const labelled = (text: string) => ({
    ...line('l', 0, 0, 200, 0),
    label: {
      text,
      verticalAlign: 'middle' as const,
      style: { ...DEFAULT_LINE.label },
    },
  });

  test('sit centred half-way along the line, with a gap around the words', () => {
    const { box, gap } = lineLabelLayout(labelled('hello'));
    expect(box.x + box.width / 2).toBeCloseTo(100);
    expect(box.y + box.height / 2).toBeCloseTo(0);
    expect(gap).toEqual({
      x: box.x - 6,
      y: box.y - 3,
      width: box.width + 12,
      height: box.height + 6,
    });
    // The box takes the label in; a hit on the words takes the line.
    expect(lineBox(labelled('hello')).y).toBeLessThanOrEqual(gap.y);
    expect(hitsLine(labelled('hello'), { x: 100, y: box.y + 2 }, 0)).toBe(true);
    expect(hitsLine(labelled(''), { x: 100, y: box.y + 2 }, 0)).toBe(false);
  });

  test('wrap at 220 px', () => {
    const { box } = lineLabelLayout(labelled('a long label '.repeat(12)));
    expect(box.width).toBeLessThanOrEqual(220);
    expect(box.height).toBeGreaterThan(DEFAULT_LINE.label.fontSize * 2);
  });

  test('follow when the attached blocks move', () => {
    const s = store([
      rect('a', 0, 0),
      rect('b', 300, 0),
      { ...tied('l', 'a', 'b'), label: labelled('x').label },
    ]);
    const before = lineLabelLayout(byId(s.document, 'l')).box;
    s.change((draft) => moveElements(draft, ['a', 'b'], 40, 80));
    const after = lineLabelLayout(byId(s.document, 'l')).box;
    expect(after.x - before.x).toBeCloseTo(40);
    expect(after.y - before.y).toBeCloseTo(80);
  });
});

describe('hit testing', () => {
  test('a curve is hit along its curve, not its chord', () => {
    const curve = { ...line('l', 0, 0, 100, 0), route: 'curve' as const, bend: 20 };
    expect(hitsLine(curve, { x: 50, y: 20 }, 1)).toBe(true);
    expect(hitsLine(curve, { x: 50, y: 0 }, 1)).toBe(false);
  });
});

describe('commands', () => {
  test('addLine makes a line or arrow, attached as asked; a click makes it 160 px long', () => {
    const s = store([rect('a', 0, 0)]);
    let id = '';
    s.change((draft) => {
      id = addLine(draft, 'arrow', { x: 50, y: 30 }, null, DEFAULT_LINE, {
        startBinding: { elementId: 'a' },
      });
    });
    const l = byId(s.document, id);
    expect(l).toMatchObject({ shape: 'arrow', route: 'straight', fill: null });
    expect(l.startBinding).toEqual({ elementId: 'a' });
    // Its free end is where the click put it; the start sits on a's edge.
    expect(ends(l)).toEqual({ start: { x: 106, y: 30 }, end: { x: 210, y: 30 } });
    s.change((draft) => {
      id = addLine(
        draft,
        'line',
        { x: 0, y: 200 },
        { x: 100, y: 300 },
        {
          ...DEFAULT_LINE,
          route: 'curve',
        },
      );
    });
    expect(byId(s.document, id).bend).toBeCloseTo(Math.hypot(100, 100) * 0.2);
  });

  test('updateLines restyles lines only; a new curve bends, the label takes the colour', () => {
    const s = store([
      rect('r', 0, 0),
      {
        ...line('l', 0, 0, 100, 0),
        label: { text: 'x', verticalAlign: 'middle', style: { ...DEFAULT_LINE.label } },
      },
    ]);
    let changed: string[] = [];
    s.change((draft) => {
      changed = updateLines(draft, ['r', 'l'], {
        stroke: '#ff0000',
        route: 'curve',
        strokeDash: 'dashed',
        shape: 'line',
        wobble: 9,
      });
    });
    expect(changed).toEqual(['l']);
    expect(byId(s.document, 'l')).toMatchObject({
      stroke: '#ff0000',
      route: 'curve',
      bend: 20,
      strokeDash: 'dashed',
      shape: 'line',
      wobble: 3,
      label: { style: { color: '#ff0000' } },
    });
    s.change((draft) => updateLines(draft, ['l'], { route: 'elbow', strokeDash: 'solid' }));
    expect(byId(s.document, 'l')).toMatchObject({ route: 'elbow', bend: 0 });
    expect(byId(s.document, 'l').strokeDash).toBeUndefined();
  });

  test('line defaults ignore values of the wrong type', () => {
    const next = lineDefaults(DEFAULT_LINE, {
      stroke: '',
      route: 'zigzag' as never,
      strokeStyle: 'neat',
      fontSize: -3,
      font: 'Caveat',
    });
    expect(next).toMatchObject({ stroke: 'auto', route: 'straight', strokeStyle: 'neat' });
    expect(next.label).toMatchObject({ font: 'Caveat', fontSize: 18 });
  });
});

describe('the store', () => {
  test('a loaded document has its lines put on their blocks, with no undo step', () => {
    const s = store([]);
    s.load(doc([rect('a', 0, 0), rect('b', 300, 0), tied('l', 'a', 'b')]));
    expect(ends(byId(s.document, 'l')).start).toEqual({ x: 106, y: 30 });
    expect(s.canUndo).toBe(false);
  });

  test('a change that changes nothing stays nothing', () => {
    let calls = 0;
    const s = createDocumentStore(doc([rect('a', 0, 0)]), {
      normalize: () => {
        calls += 1;
      },
    });
    calls = 0;
    expect(s.change(() => {})).toBe(false);
    expect(calls).toBe(0);
  });
});

describe('the box', () => {
  test('takes in a curve and an arrowhead', () => {
    const curve = { ...line('l', 0, 0, 100, 0), route: 'curve' as const, bend: 20 };
    const box = lineBox(curve);
    expect(box.y + box.height).toBeGreaterThanOrEqual(20);
    expect(worldBox(curve, undefined)).toEqual(box);
  });

  test('text measured again redraws a labelled line, not plain shapes or lines', () => {
    const svg = new FakeDocument().createElementNS('', 'svg');
    const view = new SceneView(svg as unknown as SVGSVGElement, { idPrefix: 't' });
    const labelled = {
      ...line('labelled', 0, 200, 200, 200),
      label: { text: 'owns', verticalAlign: 'middle' as const, style: DEFAULT_LINE_LABEL_STYLE },
    };
    const d = createDocumentStore(
      doc([rect('a', 0, 0), line('plain', 0, 100, 200, 100), labelled]),
    ).document;
    view.update(d);
    const node = (id: string) => svg.find('data-id', id)[0];
    const before = ['a', 'plain', 'labelled'].map(node);
    resetTextLayouts();
    view.remeasure();
    view.update(d);
    expect(node('a')).toBe(before[0]);
    expect(node('plain')).toBe(before[1]);
    expect(node('labelled')).not.toBe(before[2]);
  });
});
