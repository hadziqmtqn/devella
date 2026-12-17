// Table grips (#217): where a row's and a column's grip sits and what grabs it (turned, zoomed,
// a finger), which grips show, the gap a drag lands in, the drag gesture itself (one move on
// release, Esc moves nothing) and the overlay that draws it all.

import { describe, expect, test, vi } from 'vitest';
import type { Document, Element, TableElement } from '../src';
import { toSvgString } from '../src';
import type { PointerInfo } from '../src/input/controller';
import { type Point, toWorld } from '../src/model/geometry';
import { renderOverlay } from '../src/selection/overlay';
import { createDocumentStore } from '../src/store';
import { dropGap, gapIndex, gripDrag, type TableDrop } from '../src/table/grip-drag';
import { gripAt, gripCenter, gripsAt, gripTable, TableGrips } from '../src/table/grips';
import { table } from './fixtures';

// One line of the fixture's text is 26 px, so every row is 42 px: rows start at 0, 42, 84, 126
// and the table ends at 168. Columns 120, 80 and 80 px wide start at 0, 120 and 200.
const ROW = 42;

function abc(extra: Partial<TableElement> = {}): TableElement {
  return Object.freeze({
    ...table('t', 0, 0),
    cells: [
      ['Name', 'Type', 'Note'],
      ['a', 'int', 'x'],
      ['b', 'text', 'y'],
      ['c', 'bool', 'z'],
    ],
    colWidths: [120, 80, 80],
    ...extra,
  }) as TableElement;
}

function docWith(elements: Element[], zoom = 1): Document {
  return {
    schemaVersion: 2,
    id: 'doc_grips',
    title: 'Grips',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
}

function pointer(world: Point, pointerType = 'mouse'): PointerInfo {
  return {
    screen: world,
    world,
    shift: false,
    alt: false,
    mod: false,
    event: { pointerType } as PointerEvent,
  };
}

describe('where the grips are', () => {
  test('left of a body row and above a column, the same screen size at any zoom', () => {
    const t = abc();
    expect(gripCenter(t, { axis: 'row', index: 1 }, 1)).toEqual({ x: -18, y: ROW + ROW / 2 });
    expect(gripCenter(t, { axis: 'row', index: 1 }, 2)).toEqual({ x: -9, y: ROW + ROW / 2 });
    expect(gripCenter(t, { axis: 'column', index: 1 }, 1)).toEqual({ x: 160, y: -18 });
    // The header row has none; without a header, row 0 has one.
    expect(gripCenter(t, { axis: 'row', index: 0 }, 1)).toBeNull();
    expect(gripCenter(abc({ header: false }), { axis: 'row', index: 0 }, 1)).not.toBeNull();
    expect(gripCenter(t, { axis: 'row', index: 4 }, 1)).toBeNull();
    expect(gripCenter(t, { axis: 'column', index: 3 }, 1)).toBeNull();
  });

  test('gripAt: on a grip only, further for a finger, on a turned table too', () => {
    const t = abc();
    expect(gripAt(t, undefined, { x: -18, y: 63 }, 1)).toEqual({ axis: 'row', index: 1 });
    expect(gripAt(t, undefined, { x: 163, y: -20 }, 1)).toEqual({ axis: 'column', index: 1 });
    // The header's place, the cells and the table's edge are not grips.
    expect(gripAt(t, undefined, { x: -18, y: 21 }, 1)).toBeNull();
    expect(gripAt(t, undefined, { x: 60, y: 63 }, 1)).toBeNull();
    expect(gripAt(t, undefined, { x: -2, y: 63 }, 1)).toBeNull();
    // 12 px off the grip's middle: too far for a mouse, near enough for a finger.
    expect(gripAt(t, undefined, { x: -30, y: 63 }, 1)).toBeNull();
    expect(gripAt(t, undefined, { x: -30, y: 63 }, 1, true)).toEqual({ axis: 'row', index: 1 });
    // At zoom 2 the grip is 9 world px out.
    expect(gripAt(t, undefined, { x: -9, y: 63 }, 2)).toEqual({ axis: 'row', index: 1 });

    const turned = abc({ rotation: 90 });
    const at = toWorld(turned, undefined, { x: 160, y: -18 });
    expect(gripAt(turned, undefined, at, 1)).toEqual({ axis: 'column', index: 1 });
    expect(gripAt(turned, undefined, { x: 160, y: -18 }, 1)).toBeNull();
  });

  test('gripsAt: the row and column the pointer is over or beside', () => {
    const t = abc();
    expect(gripsAt(t, undefined, { x: 130, y: 70 }, 1)).toEqual({ id: 't', row: 1, col: 1 });
    expect(gripsAt(t, undefined, { x: -20, y: 70 }, 1)).toEqual({ id: 't', row: 1, col: null });
    expect(gripsAt(t, undefined, { x: 130, y: -20 }, 1)).toEqual({ id: 't', row: null, col: 1 });
    // Over the header: its column, no row.
    expect(gripsAt(t, undefined, { x: 130, y: 10 }, 1)).toEqual({ id: 't', row: null, col: 1 });
    expect(gripsAt(t, undefined, { x: -50, y: 70 }, 1)).toEqual({ id: 't', row: null, col: null });
  });

  test('only the one selected table, and not when it is locked', () => {
    const doc = docWith([abc(), abc({ id: 'u' }), abc({ id: 'l', locked: true })]);
    expect(gripTable(doc, ['t'])?.id).toBe('t');
    expect(gripTable(doc, ['t', 'u'])).toBeNull();
    expect(gripTable(doc, ['l'])).toBeNull();
  });
});

describe('TableGrips', () => {
  test('hover shows the row and column under the pointer; a press its cell’s; null hides', () => {
    const grips = new TableGrips();
    const heard = vi.fn();
    grips.on(heard);
    const doc = docWith([abc()]);
    grips.hover(doc, ['t'], { x: 130, y: 70 });
    expect(grips.shown).toEqual({ id: 't', row: 1, col: 1 });
    // The same row and column again: nothing new to draw.
    grips.hover(doc, ['t'], { x: 140, y: 75 });
    expect(heard).toHaveBeenCalledTimes(1);
    grips.hover(doc, [], { x: 130, y: 70 });
    expect(grips.shown).toBeNull();
    grips.pressed({ id: 't', row: 2, col: 0 });
    expect(grips.shown).toEqual({ id: 't', row: 2, col: 0 });
    grips.hover(doc, ['t'], null);
    expect(grips.shown).toBeNull();
    expect(heard).toHaveBeenCalledTimes(4);
  });
});

describe('dropping', () => {
  test('dropGap: the nearest gap, never above the header', () => {
    const t = abc();
    expect(dropGap(t, 'row', { x: 50, y: 5 })).toBe(1);
    expect(dropGap(t, 'row', { x: 50, y: 150 })).toBe(4);
    expect(dropGap(t, 'row', { x: 50, y: 500 })).toBe(4);
    expect(dropGap(abc({ header: false }), 'row', { x: 50, y: 5 })).toBe(0);
    expect(dropGap(t, 'column', { x: 195, y: 0 })).toBe(2);
    expect(dropGap(t, 'column', { x: -40, y: 0 })).toBe(0);
  });

  test('gapIndex: where the row lands, the gaps either side of it moving nothing', () => {
    expect(gapIndex(1, 4)).toBe(3);
    expect(gapIndex(3, 1)).toBe(1);
    expect(gapIndex(2, 2)).toBe(2);
    expect(gapIndex(2, 3)).toBe(2);
  });

  function host(elements: Element[] = [abc()]) {
    const store = createDocumentStore(docWith(elements));
    const shown: (TableDrop | null)[] = [];
    const move = vi.fn(() => true);
    return {
      store,
      selection: () => ['t'],
      show: (drop: TableDrop | null) => shown.push(drop),
      move,
      shown,
    };
  }

  test('a row dragged down by its grip moves once, on release', () => {
    const h = host();
    const gesture = gripDrag(h, pointer({ x: -18, y: 63 }));
    expect(gesture?.cursor).toBe('grabbing');
    expect(h.shown).toEqual([{ id: 't', axis: 'row', from: 1, gap: 1 }]);
    gesture?.move(pointer({ x: 40, y: 150 }));
    expect(h.shown.at(-1)).toEqual({ id: 't', axis: 'row', from: 1, gap: 4 });
    expect(h.move).not.toHaveBeenCalled();
    gesture?.end(pointer({ x: 40, y: 150 }));
    expect(h.move).toHaveBeenCalledWith({ id: 't', axis: 'row', from: 1, to: 3 });
    expect(h.shown.at(-1)).toBeNull();
  });

  test('a column dragged right, on a turned table', () => {
    const h = host([abc({ rotation: 90 })]);
    const t = h.store.document.elements[0] as TableElement;
    const gesture = gripDrag(h, pointer(toWorld(t, undefined, { x: 60, y: -18 })));
    gesture?.move(pointer(toWorld(t, undefined, { x: 250, y: 40 })));
    gesture?.end(pointer(toWorld(t, undefined, { x: 250, y: 40 })));
    expect(h.move).toHaveBeenCalledWith({ id: 't', axis: 'column', from: 0, to: 2 });
  });

  test('Esc, a drop where it was, a locked table and a press off the grips move nothing', () => {
    const h = host();
    const cancelled = gripDrag(h, pointer({ x: -18, y: 63 }));
    cancelled?.move(pointer({ x: 40, y: 150 }));
    cancelled?.cancel();
    expect(h.shown.at(-1)).toBeNull();
    const stayed = gripDrag(h, pointer({ x: -18, y: 63 }));
    stayed?.move(pointer({ x: 40, y: 80 }));
    stayed?.end(pointer({ x: 40, y: 80 }));
    expect(h.move).not.toHaveBeenCalled();

    expect(gripDrag(host([abc({ locked: true })]), pointer({ x: -18, y: 63 }))).toBeNull();
    expect(gripDrag(h, pointer({ x: 60, y: 63 }))).toBeNull();
  });
});

describe('the overlay', () => {
  const t = (key: string) => key;

  test('the grips that show, none for the header, hidden while a grip is dragged', () => {
    const doc = docWith([abc()]);
    const base = { doc, ids: ['t'], zoom: 1, tool: {} };
    const svg = (input: Parameters<typeof renderOverlay>[0]) =>
      renderOverlay(input, t).map(toSvgString).join('');
    const shown = svg({ ...base, grips: { id: 't', row: 1, col: 2 } });
    expect(shown).toContain('data-table-grip="row:1"');
    expect(shown).toContain('data-table-grip="column:2"');
    const header = svg({ ...base, grips: { id: 't', row: 0, col: null } });
    expect(header).not.toContain('data-table-grip');
    // Another selection or a locked table: no grips.
    expect(svg({ ...base, ids: [], grips: { id: 't', row: 1, col: 1 } })).not.toContain('grip');
    const locked = docWith([abc({ locked: true })]);
    expect(svg({ ...base, doc: locked, grips: { id: 't', row: 1, col: 1 } })).not.toContain('grip');

    const dragging = svg({
      ...base,
      grips: { id: 't', row: 1, col: 2 },
      tool: { mode: 'reorder', drop: { id: 't', axis: 'row', from: 1, gap: 4 } },
    });
    expect(dragging).toContain('data-table-drop="row:4"');
    expect(dragging).toContain('data-table-moving="row:1"');
    expect(dragging).toContain(`y1="${4 * ROW}"`);
    expect(dragging).not.toContain('data-table-grip');
    expect(dragging).not.toContain('data-handle');
  });
});
