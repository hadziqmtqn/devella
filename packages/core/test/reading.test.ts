import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createDocumentStore,
  createEditor,
  createEmptyDocument,
  type Document,
  type Element,
  type ReadingPage,
  type Sheet,
} from '../src';
import type { PointerInfo } from '../src/input/controller';
import { removeSheet, renameSheet, sheetOrigins } from '../src/pages';
import {
  pressTurn,
  type ReadingBarPlace,
  ReadingMode,
  ReadingTargets,
  readingKey,
  readingViewport,
  turnedPage,
  WheelTurns,
} from '../src/reading';
import { bindReadingKeys } from '../src/reading/keys';
import { ReadingTool } from '../src/reading/tool';
import { SpatialIndex } from '../src/render/spatial';
import { todoLayout } from '../src/todo/layout';
import { standsAtSide } from '../src/ui/reading/side';
import { type FakeElement, FakeEventTarget, fakeContainer } from './fake-dom';
import { rect, textBox, todo } from './fixtures';

function sheet(id: string, name: string, order: number): Sheet {
  return {
    id,
    name,
    x: order * 900,
    y: 0,
    width: 800,
    height: 1000,
    paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
    order,
  };
}

const on = <T extends Element>(el: T, parentId: string | null): T => ({ ...el, parentId });

function doc(sheets: Sheet[], elements: Element[] = []): Document {
  return { ...createEmptyDocument('Reading'), sheets, elements };
}

const three = () => [sheet('p1', 'One', 0), sheet('p2', 'Two', 1), sheet('p3', 'Three', 2)];

describe('reading keys and turns', () => {
  test('page keys turn, Esc leaves, other keys and modified keys do nothing', () => {
    for (const key of ['ArrowRight', 'ArrowDown', 'PageDown', ' ']) {
      expect(readingKey({ key })).toBe('next');
    }
    for (const key of ['ArrowLeft', 'ArrowUp', 'PageUp']) {
      expect(readingKey({ key })).toBe('previous');
    }
    expect(readingKey({ key: ' ', shiftKey: true })).toBe('previous');
    expect(readingKey({ key: 'Home' })).toBe('first');
    expect(readingKey({ key: 'End' })).toBe('last');
    expect(readingKey({ key: 'Escape' })).toBe('exit');
    expect(readingKey({ key: 'v' })).toBeNull();
    expect(readingKey({ key: 'ArrowRight', ctrlKey: true })).toBeNull();
    expect(readingKey({ key: 'ArrowRight', metaKey: true })).toBeNull();
  });

  test('a turn stays within the pages', () => {
    expect(turnedPage(0, 3, 'next')).toBe(1);
    expect(turnedPage(2, 3, 'next')).toBe(2);
    expect(turnedPage(0, 3, 'previous')).toBe(0);
    expect(turnedPage(1, 3, 'first')).toBe(0);
    expect(turnedPage(0, 3, 'last')).toBe(2);
    expect(turnedPage(0, 0, 'next')).toBe(-1);
  });

  test('a sideways swipe turns; a tap turns on the outer thirds only', () => {
    expect(pressTurn(-80, 10, 400, 900)).toBe('next');
    expect(pressTurn(80, -10, 400, 900)).toBe('previous');
    // Mostly up or down, or too short: not a swipe, and too far for a tap.
    expect(pressTurn(-60, 70, 400, 900)).toBeNull();
    expect(pressTurn(-30, 0, 400, 900)).toBeNull();
    expect(pressTurn(0, 0, 850, 900)).toBe('next');
    expect(pressTurn(2, 2, 601, 900)).toBe('next');
    expect(pressTurn(0, 0, 50, 900)).toBe('previous');
    expect(pressTurn(0, 0, 299, 900)).toBe('previous');
    expect(pressTurn(0, 0, 450, 900)).toBeNull();
    expect(pressTurn(0, 0, 50, 0)).toBeNull();
  });

  test('one wheel scroll turns one page; a long one at most one per 800 ms', () => {
    const wheel = new WheelTurns();
    expect(wheel.wheel({ deltaX: 0, deltaY: 40 }, 0)).toBe('next');
    // Momentum: the same scroll goes on.
    for (let t = 16; t < 700; t += 16) expect(wheel.wheel({ deltaX: 0, deltaY: 30 }, t)).toBeNull();
    expect(wheel.wheel({ deltaX: 0, deltaY: 30 }, 820)).toBe('next');
    // After a pause, a new scroll turns at once, either way.
    expect(wheel.wheel({ deltaX: 0, deltaY: -40 }, 1100)).toBe('previous');
    // Small deltas never turn; sideways counts when it is larger; lines count as 16 px.
    expect(wheel.wheel({ deltaX: 0, deltaY: 5 }, 2000)).toBeNull();
    expect(wheel.wheel({ deltaX: 50, deltaY: 5 }, 3000)).toBe('next');
    expect(wheel.wheel({ deltaX: 0, deltaY: -1, deltaMode: 1 }, 4000)).toBe('previous');
  });

  test('the page is fitted whole, centred, above the bar', () => {
    const box = { x: 900, y: 0, width: 800, height: 1000 };
    const v = readingViewport(box, 1200, 900);
    // Height decides: 900 - 28 - 84 = 788 px for 1000 units.
    expect(v.zoom).toBeCloseTo(0.788);
    expect(v.x + box.x * v.zoom + (box.width * v.zoom) / 2).toBeCloseTo(600);
    expect(v.y + box.y * v.zoom).toBeCloseTo(28);
    // Narrow screens keep 16 px at the sides; a small page zooms in no further than 300%.
    const narrow = readingViewport({ x: 0, y: 0, width: 800, height: 100 }, 400, 900);
    expect(narrow.zoom).toBeCloseTo(368 / 800);
    expect(readingViewport({ x: 0, y: 0, width: 50, height: 50 }, 1200, 900).zoom).toBe(3);
  });

  test('the page is fitted and centred in the room the insets leave, at every edge', () => {
    const insets = { top: 20, right: 100, bottom: 60, left: 40 };
    const tall = { x: 900, y: 50, width: 800, height: 1000 };
    // Height decides: 900 - (20 + 28) - (84 + 60) = 708 px for 1000 units.
    const v = readingViewport(tall, 1200, 900, insets);
    expect(v.zoom).toBeCloseTo(0.708);
    expect(v.y + tall.y * v.zoom).toBeCloseTo(48);
    expect(v.y + (tall.y + tall.height) * v.zoom).toBeCloseTo(900 - 144);
    // The middle of 40 … 1100.
    expect(v.x + (tall.x + tall.width / 2) * v.zoom).toBeCloseTo(570);

    // Width decides: 1200 - 140 - 2 × 48 = 964 px, and halfway down between 48 and 756.
    const wide = { x: 0, y: 0, width: 1000, height: 100 };
    const w = readingViewport(wide, 1200, 900, insets);
    expect(w.zoom).toBeCloseTo(0.964);
    expect(w.x).toBeCloseTo(88);
    expect(w.y + 50 * w.zoom).toBeCloseTo((48 + 756) / 2);
  });

  test('the side margins are narrow below 700 px between the insets; the bottom one stays', () => {
    const wide = { x: 0, y: 0, width: 1000, height: 10 };
    const side = { top: 0, right: 60, bottom: 0, left: 0 };
    expect(readingViewport(wide, 700, 900).zoom).toBeCloseTo(0.604);
    expect(readingViewport(wide, 699, 900).zoom).toBeCloseTo(0.667);
    expect(readingViewport(wide, 760, 900, side).zoom).toBeCloseTo(0.604);
    expect(readingViewport(wide, 759, 900, side).zoom).toBeCloseTo(0.667);
    // Height decides: 800 - 28 - 84 = 688 px for 1000 units, on both sides of 700 px.
    const tall = { x: 0, y: 0, width: 800, height: 1000 };
    expect(readingViewport(tall, 699, 800).zoom).toBeCloseTo(0.688);
    expect(readingViewport(tall, 700, 800).zoom).toBeCloseTo(0.688);
  });

  test('a raised bar takes its lift from the bottom of the room', () => {
    const tall = { x: 0, y: 0, width: 800, height: 1000 };
    const v = readingViewport(tall, 400, 500, noInsets(), { at: 'bottom', lift: 28 });
    // 500 - 28 - (84 + 28) = 360 px for 1000 units.
    expect(v.zoom).toBeCloseTo(0.36);
    expect(v.y).toBeCloseTo(28);
  });

  // The bar as it is on a phone, and the watermark in the corner.
  const atLeft = { at: 'left', width: 92, corner: { width: 130, height: 38 } } as const;

  test('beside a bar at the left the page gets nearly the full height', () => {
    // The phone of #325 held sideways, with a host's bar of 62 px and a cutout at the right.
    const insets = { top: 0, right: 28, bottom: 62, left: 0 };
    const a4 = { x: 900, y: 50, width: 794, height: 1123 };
    const v = readingViewport(a4, 800, 281, insets, atLeft);
    // 281 - 62 - 2 × 12 = 195 px for 1123 units; with the bar at the bottom it was 107 px.
    expect(v.zoom).toBeCloseTo(195 / 1123);
    expect(v.y + a4.y * v.zoom).toBeCloseTo(12);
    // It still stands in the middle between the insets, as the bar does not reach it there.
    expect(v.x + (a4.x + a4.width / 2) * v.zoom).toBeCloseTo(772 / 2);
  });

  test('beside a bar at the left a wide page keeps clear of the watermark too', () => {
    // Above it: 390 - 12 - (38 + 8) = 332 px for 794 units, and it starts beside the bar when
    // the middle is too far left.
    const a4 = { x: 0, y: 0, width: 1123, height: 794 };
    const v = readingViewport(a4, 600, 390, noInsets(), atLeft);
    expect(v.zoom).toBeCloseTo(332 / 794);
    expect(v.y).toBeCloseTo(12);
    expect(v.x).toBeCloseTo(92);
    // Left of it, where that shows the page larger: 700 - 92 - (130 + 8) = 470 px.
    const wide = { x: 0, y: 0, width: 600, height: 200 };
    const corner = { width: 130, height: 100 };
    const w = readingViewport(wide, 700, 200, noInsets(), { ...atLeft, corner });
    expect(w.zoom).toBeCloseTo(470 / 600);
    expect(w.x).toBeCloseTo(92);
    expect(w.y + 100 * w.zoom).toBeCloseTo(100);
  });

  test('at the side, every page is clear of both and hardly ever smaller than above the bar', () => {
    const shapes = [
      [600, 1500],
      [794, 1123],
      [1000, 1000],
      [1123, 794],
      [1247, 813],
      [1280, 720],
    ] as const;
    let seen = 0;
    for (let height = 180; height < 450; height += 6) {
      for (let width = 180; width < 1000; width += 10) {
        if (!standsAtSide({ width, height })) continue;
        for (const [w, h] of shapes) {
          const box = { x: 0, y: 0, width: w, height: h };
          const v = readingViewport(box, width, height, noInsets(), atLeft);
          const [right, bottom] = [v.x + w * v.zoom, v.y + h * v.zoom];
          expect(v.x).toBeGreaterThanOrEqual(92 - 1e-6);
          expect(v.y).toBeGreaterThanOrEqual(12 - 1e-6);
          expect(right <= width - 137.9 || bottom <= height - 45.9).toBe(true);
          expect(v.zoom).toBeGreaterThanOrEqual(readingViewport(box, width, height).zoom * 0.97);
          seen += 1;
        }
      }
    }
    expect(seen).toBeGreaterThan(1000);
  });

  test('insets larger than the canvas give the smallest zoom, not a broken view', () => {
    const insets = { top: 400, right: 400, bottom: 400, left: 400 };
    const v = readingViewport({ x: 0, y: 0, width: 800, height: 1000 }, 300, 300, insets);
    expect(v.zoom).toBe(0.1);
    expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true);
  });
});

const noInsets = () => ({ top: 0, right: 0, bottom: 0, left: 0 });

function reading(
  initial: Document,
  size = { width: 1200, height: 900 },
  insets = noInsets(),
  bar = (): ReadingBarPlace => ({ at: 'bottom', lift: 0 }),
) {
  const store = createDocumentStore(initial);
  const shown: (string | null)[] = [];
  const prepare = vi.fn();
  const mode = new ReadingMode({
    store,
    size: () => size,
    insets: () => insets,
    bar,
    visible: () => ({ x: 900, y: 0, width: 1000, height: 900 }),
    prepare,
    showing: (id) => shown.push(id),
  });
  const events: (ReadingPage | null)[] = [];
  mode.on((page) => events.push(page));
  return { store, mode, shown, prepare, events };
}

describe('reading mode state', () => {
  test('starts on the page most in view, turns, and fits each page', () => {
    const { store, mode, shown, prepare, events } = reading(doc(three()));
    expect(mode.commands.getReadingPage()).toBeNull();
    expect(mode.enter()).toBe(true);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(mode.commands.getReadingPage()).toEqual({ id: 'p2', name: 'Two', index: 1, count: 3 });
    expect(shown).toEqual(['p2']);
    expect(store.document.viewport).toEqual(
      readingViewport({ x: 900, y: 0, width: 800, height: 1000 }, 1200, 900),
    );
    mode.turn('next');
    mode.turn('next'); // the last page stays
    expect(mode.pageId).toBe('p3');
    mode.turn('first');
    expect(events.map((p) => p?.index)).toEqual([1, 2, 0]);
    expect(shown).toEqual(['p2', 'p3', 'p1']);
  });

  test('a page is chosen by index (kept within the pages) or by id', () => {
    const { mode } = reading(doc(three()));
    expect(mode.commands.setReadingPage(1)).toBe(false); // not reading
    mode.enter('p1');
    expect(mode.commands.setReadingPage(9)).toBe(true);
    expect(mode.pageId).toBe('p3');
    expect(mode.commands.setReadingPage(-4)).toBe(true);
    expect(mode.pageId).toBe('p1');
    expect(mode.commands.setReadingPage('p2')).toBe(true);
    expect(mode.commands.setReadingPage('nope')).toBe(false);
    expect(mode.pageId).toBe('p2');
  });

  test('without pages, or with an unknown page, it does not start', () => {
    expect(reading(doc([])).mode.enter()).toBe(false);
    const { mode, prepare } = reading(doc(three()));
    expect(mode.enter('nope')).toBe(false);
    expect(mode.active).toBe(false);
    expect(prepare).not.toHaveBeenCalled();
  });

  test('leaving puts the view back, or shows the last page read whole', () => {
    const { store, mode, events } = reading(doc(three()));
    const before = store.document.viewport;
    mode.enter();
    expect(mode.exit()).toBe(true);
    expect(store.document.viewport).toEqual(before);
    expect(events.at(-1)).toBeNull();
    expect(mode.exit()).toBe(false);

    mode.enter('p1');
    mode.turn('next');
    mode.turn('next');
    mode.exit();
    expect(store.document.viewport).toEqual(
      readingViewport({ x: 1800, y: 0, width: 800, height: 1000 }, 1200, 900),
    );
  });

  test('never changes the document: only the viewport moves', () => {
    const initial = doc(three(), [on(rect('r', 10, 10), 'p1')]);
    const { store, mode } = reading(initial);
    const content = store.document.elements;
    const sheets = store.document.sheets;
    mode.enter();
    mode.turn('next');
    mode.exit();
    expect(store.document.elements).toBe(content);
    expect(store.document.sheets).toBe(sheets);
    expect(store.canUndo).toBe(false);
  });

  test('follows the document: a renamed, removed or last page', () => {
    const { store, mode, events } = reading(doc(three()));
    mode.enter('p2');
    store.change((d) => renameSheet(d, 'p2', 'Second'));
    mode.changed();
    expect(events.at(-1)).toMatchObject({ id: 'p2', name: 'Second' });
    store.change((d) => removeSheet(d, 'p2'));
    mode.changed();
    // The page now in its place.
    expect(mode.commands.getReadingPage()).toEqual({
      id: 'p3',
      name: 'Three',
      index: 1,
      count: 2,
    });
    store.change((d) => {
      removeSheet(d, 'p1');
      removeSheet(d, 'p3');
    });
    mode.changed();
    expect(mode.active).toBe(false);
    expect(events.at(-1)).toBeNull();
  });

  test('fits again when the canvas changes size', () => {
    const size = { width: 1200, height: 900 };
    const { store, mode } = reading(doc(three()), size);
    mode.enter('p1');
    size.width = 600;
    size.height = 500;
    mode.refit();
    expect(store.document.viewport).toEqual(
      readingViewport({ x: 0, y: 0, width: 800, height: 1000 }, 600, 500),
    );
  });

  test('keeps clear of the bar: when it is raised, and when it goes to the side', () => {
    const size = { width: 800, height: 300 };
    let bar: ReadingBarPlace = { at: 'bottom', lift: 0 };
    const { store, mode } = reading(doc(three()), size, noInsets(), () => bar);
    const fitted = () =>
      readingViewport({ x: 0, y: 0, width: 800, height: 1000 }, 800, 300, noInsets(), bar);
    mode.enter('p1');
    expect(store.document.viewport).toEqual(fitted());
    bar = { at: 'bottom', lift: 28 };
    mode.refit();
    expect(store.document.viewport).toEqual(fitted());
    bar = { at: 'left', width: 92, corner: { width: 130, height: 38 } };
    mode.refit();
    expect(store.document.viewport).toEqual(fitted());
    expect(store.document.viewport.zoom).toBeCloseTo(0.276);
  });

  test('counts the insets: at the start, on a turn, when they change, and on leaving', () => {
    const size = { width: 1200, height: 900 };
    const insets = { ...noInsets(), bottom: 60 };
    const { store, mode } = reading(doc(three()), size, insets);
    const fitted = (x: number) =>
      readingViewport({ x, y: 0, width: 800, height: 1000 }, 1200, 900, { ...insets });
    const before = store.document.viewport;
    mode.refit(); // not reading: nothing moves
    expect(store.document.viewport).toEqual(before);

    mode.enter('p1');
    expect(store.document.viewport).toEqual(fitted(0));
    mode.turn('next');
    expect(store.document.viewport).toEqual(fitted(900));
    insets.bottom = 0;
    insets.left = 80;
    mode.refit();
    expect(store.document.viewport).toEqual(fitted(900));
    // Another page than it started on: what is on screen stays as it is.
    const shown = store.document.viewport;
    mode.exit();
    expect(store.document.viewport).toEqual(shown);
  });
});

describe('reading click targets', () => {
  const pages = three();
  const els = [on(rect('a', 10, 10), 'p1'), on(rect('b', 10, 10), 'p2')];
  const store = createDocumentStore(doc(pages, els));
  const index = new SpatialIndex();
  index.sync(store.document.elements, sheetOrigins(store.document));

  test('only blocks on the page being read answer, in the order kinds were added', () => {
    const targets = new ReadingTargets();
    const seen: string[] = [];
    targets.add((el) => {
      seen.push(`late:${el.id}`);
      return null;
    });
    const remove = targets.add((el) => ({ cursor: 'pointer', run: () => seen.push(el.id) }), true);
    targets.at(store, index, 'p1', { x: 20, y: 20 })?.run();
    expect(seen).toEqual(['a']);
    // Page two's block is drawn at 900 + 10.
    expect(targets.at(store, index, 'p1', { x: 920, y: 20 })).toBeNull();
    targets.at(store, index, 'p2', { x: 920, y: 20 })?.run();
    expect(seen).toEqual(['a', 'b']);
    remove();
    expect(targets.at(store, index, 'p1', { x: 20, y: 20 })).toBeNull();
    expect(seen.at(-1)).toBe('late:a');
  });
});

describe('reading keys', () => {
  const key = (k: string, target: unknown = { tagName: 'svg' }, type = 'keydown') => ({
    type,
    key: k,
    target,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    isComposing: false,
    stopImmediatePropagation: vi.fn(),
    preventDefault: vi.fn(),
  });

  test('turn pages and leave while reading; every other key stops at the container', () => {
    const container = new FakeEventTarget();
    let active = true;
    const turns: string[] = [];
    const stop = bindReadingKeys(container as unknown as HTMLElement, {
      active: () => active,
      turn: (turn) => turns.push(turn),
      exit: () => turns.push('exit'),
    });
    const right = container.dispatch(key('ArrowRight'));
    expect(right.preventDefault).toHaveBeenCalled();
    expect(right.stopImmediatePropagation).toHaveBeenCalled();
    const other = container.dispatch(key('t'));
    expect(other.stopImmediatePropagation).toHaveBeenCalled();
    expect(other.preventDefault).not.toHaveBeenCalled();
    // Space on a button presses it; typing in a field and Tab are left alone.
    const button = { tagName: 'BUTTON', closest: () => ({}) };
    expect(container.dispatch(key(' ', button)).preventDefault).not.toHaveBeenCalled();
    const typed = container.dispatch(key('ArrowRight', { tagName: 'INPUT' }));
    expect(typed.stopImmediatePropagation).not.toHaveBeenCalled();
    expect(container.dispatch(key('Tab')).stopImmediatePropagation).not.toHaveBeenCalled();
    // A paste or a dropped file does not reach the document.
    const paste = container.dispatch(key('', undefined, 'paste'));
    expect(paste.stopImmediatePropagation).toHaveBeenCalled();
    container.dispatch(key('Escape'));
    expect(turns).toEqual(['next', 'exit']);
    active = false;
    expect(container.dispatch(key('ArrowRight')).stopImmediatePropagation).not.toHaveBeenCalled();
    stop();
    expect(container.listeners.get('keydown')?.size ?? 0).toBe(0);
  });
});

describe('the reading tool', () => {
  const info = (x: number, y: number): PointerInfo =>
    ({ screen: { x, y }, world: { x, y }, shift: false, alt: false, mod: false }) as PointerInfo;
  const make = (action: (() => void) | null = null) => {
    const turns: string[] = [];
    let now = 0;
    const tool = new ReadingTool({
      actionAt: () => action && { cursor: 'pointer', run: action },
      width: () => 900,
      turn: (turn) => turns.push(turn),
      now: () => now,
    });
    return { tool, turns, tick: (ms: number) => (now += ms) };
  };

  test('takes no panning, and a click on a target acts instead of turning', () => {
    const run = vi.fn();
    const { tool, turns } = make(run);
    expect(tool.pans).toBe(false);
    tool.down(info(850, 300))?.end(info(850, 300));
    expect(run).toHaveBeenCalledTimes(1);
    expect(turns).toEqual([]);
    tool.hover(info(10, 10));
    expect(tool.cursor).toBe('pointer');
  });

  test('taps on the outer thirds and swipes turn; the wheel turns once per scroll', () => {
    const { tool, turns, tick } = make();
    tool.down(info(850, 300))?.end(info(850, 300));
    tool.down(info(100, 300))?.end(info(101, 300));
    tool.down(info(450, 300))?.end(info(450, 300));
    tool.down(info(500, 300))?.end(info(380, 310));
    const wheel = (deltaY: number, ctrlKey = false) =>
      tool.wheel({ deltaX: 0, deltaY, deltaMode: 0, ctrlKey, metaKey: false } as WheelEvent);
    expect(wheel(40)).toBe(true);
    tick(16);
    wheel(40);
    tick(500);
    wheel(-40, true); // a pinch: taken, but no turn
    expect(turns).toEqual(['next', 'previous', 'next', 'next']);
  });
});

describe('reading mode in the editor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function mount(elements: Element[]) {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: doc(three(), elements), toolbar: false });
    const svg = root.children[0] as FakeElement & Record<string, unknown>;
    Object.assign(svg, {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
      setPointerCapture() {},
      releasePointerCapture() {},
      hasPointerCapture: () => false,
    });
    const pointer = (type: string, x: number, y: number) =>
      svg.dispatch({
        ...{ type, clientX: x, clientY: y, pointerId: 1, button: 0 },
        ...{ shiftKey: false, altKey: false, ctrlKey: false, metaKey: false },
        preventDefault() {},
      });
    return { editor, svg, pointer };
  }

  test('enters and leaves through the API, with the event, and clears the selection', () => {
    const { editor, svg } = mount([on(rect('r', 10, 10), 'p1')]);
    const events: (ReadingPage | null)[] = [];
    editor.on('readingchange', (page) => events.push(page));
    editor.setSelection(['r']);
    editor.setTool('rect');
    expect(editor.enterReadingMode('p2')).toBe(true);
    expect(editor.getSelection()).toEqual([]);
    expect(editor.getTool()).toBe('select');
    expect(svg.hasAttribute('data-reading')).toBe(true);
    expect(svg.find('data-sheet', 'p2')[0]?.hasAttribute('data-read')).toBe(true);
    expect(svg.find('data-sheet', 'p1')[0]?.hasAttribute('data-read')).toBe(false);
    expect(editor.setReadingPage(0)).toBe(true);
    expect(svg.find('data-sheet', 'p1')[0]?.hasAttribute('data-read')).toBe(true);
    expect(editor.exitReadingMode()).toBe(true);
    expect(svg.hasAttribute('data-reading')).toBe(false);
    expect(events.map((p) => p?.id ?? null)).toEqual(['p2', 'p1', null]);
  });

  test('a single click ticks a to-do box; a press elsewhere selects nothing', () => {
    // Screen = world at zoom 1 (no layout here, so the view is not fitted).
    const list = on(todo('t', 20, 20, 'Plan', [['Milk', false]]), 'p1');
    const { editor, pointer } = mount([list]);
    editor.enterReadingMode('p1');
    const c = todoLayout(list).items[0]?.check ?? { x: 0, y: 0, size: 0 };
    const [x, y] = [20 + c.x + c.size / 2, 20 + c.y + c.size / 2];
    pointer('pointerdown', x, y);
    pointer('pointerup', x, y);
    const now = editor.getDocument().elements[0];
    expect(now?.type === 'todo' && now.items[0]?.done).toBe(true);
    pointer('pointerdown', 200, 30);
    pointer('pointerup', 200, 30);
    expect(editor.getSelection()).toEqual([]);
    // A normal command: it undoes.
    expect(editor.undo()).toBe(true);
  });

  test('a link on another page turns to it', () => {
    const link = on(textBox('l', 20, 20, '[go](#Three)'), 'p1');
    const { editor, pointer } = mount([link]);
    editor.enterReadingMode('p1');
    pointer('pointerdown', 30, 30);
    pointer('pointerup', 30, 30);
    expect(editor.getReadingPage()?.id).toBe('p3');
  });
});
