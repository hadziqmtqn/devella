import { describe, expect, test } from 'vitest';
import { createEmptyDocument, type Document, type Editor } from '../src';
import { createTranslator } from '../src/i18n';
import { nearestSheet, OpeningView, openingViewport } from '../src/pages';
import { mountPageIndicator } from '../src/ui/page-indicator';
import { type FakeElement, fakeContainer } from './fake-dom';

const sheet = (id: string, order: number, x: number, y: number) => ({
  id,
  name: `Page ${order + 1}`,
  order,
  x,
  y,
  width: 794,
  height: 1123,
  paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#d8dde6' },
});

function withPages(...sheets: ReturnType<typeof sheet>[]): Document {
  return { ...createEmptyDocument('Pages'), sheets } as unknown as Document;
}

describe('the opening view', () => {
  test('the prototype’s formula: a tall A4 page fits its height down to 60%', () => {
    // 1440 × 900: aw 1360, ah 750, H = 1123 + 30; ah / H ≈ 0.65.
    const v = openingViewport({ x: 0, y: 0, width: 794, height: 1123 }, 1440, 900);
    const zoom = 750 / 1153;
    expect(v.zoom).toBeCloseTo(zoom, 6);
    expect(v.x).toBeCloseTo((1440 - 794 * zoom) / 2, 6);
    // It fits: centred in the space under the toolbar, with the page name above it.
    expect(v.y).toBeCloseTo(80 + (750 - 1153 * zoom) / 2 + 30 * zoom, 6);
  });

  test('on a short screen it stops at 60% and starts under the toolbar', () => {
    const v = openingViewport({ x: 100, y: 200, width: 794, height: 1123 }, 1280, 600);
    expect(v.zoom).toBe(0.6);
    expect(v.y).toBeCloseTo(80 + 30 * 0.6 - 200 * 0.6, 6);
    expect(v.x).toBeCloseTo((1280 - 794 * 0.6) / 2 - 100 * 0.6, 6);
  });

  test('never past 100%, and narrow screens fit the width', () => {
    expect(openingViewport({ x: 0, y: 0, width: 400, height: 300 }, 1440, 900).zoom).toBe(1);
    expect(openingViewport({ x: 0, y: 0, width: 794, height: 1123 }, 390, 844).zoom).toBeCloseTo(
      310 / 794,
      6,
    );
  });

  test('once, when the canvas has a size; only a document never looked at; pages only', () => {
    const doc = withPages(sheet('b', 1, 900, 0), sheet('a', 0, 0, 0));
    const opening = new OpeningView(doc.viewport);
    expect(opening.sized(doc, null)).toBeNull();
    const v = opening.sized(doc, { width: 1440, height: 900 });
    expect(v).toEqual(openingViewport({ x: 0, y: 0, width: 794, height: 1123 }, 1440, 900));
    expect(opening.sized(doc, { width: 1440, height: 900 })).toBeNull();

    const seen = { ...doc, viewport: { x: 10, y: 0, zoom: 1 } };
    expect(new OpeningView(seen.viewport).sized(seen, { width: 1440, height: 900 })).toBeNull();
    const free = withPages();
    expect(new OpeningView(free.viewport).sized(free, { width: 1440, height: 900 })).toBeNull();
    const loaded = new OpeningView(doc.viewport);
    loaded.cancel();
    expect(loaded.sized(doc, { width: 1440, height: 900 })).toBeNull();
  });
});

describe('the nearest page', () => {
  const doc = withPages(sheet('a', 0, 0, 0), sheet('b', 1, 900, 0), sheet('c', 2, 0, 1200));
  test('inside a page is 0 away; else the nearest edge wins', () => {
    expect(nearestSheet(doc, { x: 1000, y: 500 })?.id).toBe('b');
    expect(nearestSheet(doc, { x: 840, y: 100 })?.id).toBe('a'); // 46 from a, 60 from b
    expect(nearestSheet(doc, { x: 300, y: 1180 })?.id).toBe('c');
    expect(nearestSheet(withPages(), { x: 0, y: 0 })).toBeUndefined();
  });
});

describe('the page indicator', () => {
  const t = createTranslator();
  const mount = (doc: Document, current: string | null) => {
    const { container, root } = fakeContainer();
    const draw = new Set<() => void>();
    let at = current;
    let toggled = 0;
    const editor = {
      getDocument: () => doc,
      getCurrentSheet: () => at,
      on: (_: string, listener: () => void) => {
        draw.add(listener);
        return () => draw.delete(listener);
      },
    } as unknown as Editor;
    const off = mountPageIndicator(container, editor, t, () => {
      toggled += 1;
    });
    const pill = root
      .descendants()
      .find(
        (el) => (el as unknown as { className: string }).className === 'devella-page-ind',
      ) as FakeElement & {
      hidden: boolean;
      title: string;
      textContent: string;
    };
    const move = (id: string) => {
      at = id;
      for (const l of draw) l();
    };
    return { pill, move, off, root, toggled: () => toggled };
  };

  test('"current / total" for the page in the middle, named in its title; a press opens Pages', () => {
    const doc = withPages(sheet('b', 1, 900, 0), sheet('a', 0, 0, 0), sheet('c', 2, 0, 1200));
    const { pill, move, off, root, toggled } = mount(doc, 'a');
    expect(pill.hidden).toBe(false);
    expect(pill.textContent).toBe('1 / 3');
    expect(pill.title).toBe('Page 1');
    expect(pill.getAttribute('aria-label')).toBe('Current page. Open the pages list');
    move('c');
    expect(pill.textContent).toBe('3 / 3');
    pill.dispatch({ type: 'click' });
    expect(toggled()).toBe(1);
    off();
    expect(root.descendants()).toHaveLength(0);
  });

  test('hidden with fewer than two pages', () => {
    expect(mount(withPages(sheet('a', 0, 0, 0)), 'a').pill.hidden).toBe(true);
    expect(mount(withPages(), null).pill.hidden).toBe(true);
  });
});
