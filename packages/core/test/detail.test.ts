// Low detail while zoomed out (render/detail.ts, #92): hand-drawn outlines as plain strokes,
// without shading, in the editor only.
import { describe, expect, test, vi } from 'vitest';
import {
  createDocumentStore,
  type Document,
  renderShape,
  type ShapeElement,
  type TableElement,
  toSvgString,
} from '../src';
import { detailFor, FULL_DETAIL_FROM, LOW_DETAIL_BELOW } from '../src/render/detail';
import { SETTLE_MS } from '../src/render/motion';
import { SceneView } from '../src/render/view';
import { renderTable } from '../src/table/render';
import { FakeDocument } from './fake-dom';
import { example, line, rect, table } from './fixtures';

const handBox = (id = 's', x = 10): ShapeElement => ({
  ...rect(id, x, 20, 100, 60),
  fill: '#fde4ec',
  stroke: '#e5484d',
  strokeStyle: 'hand',
  wobble: 1,
  seed: 42,
});
const handLine = (): ShapeElement => ({
  ...line('l', 0, 0, 200, 80),
  strokeStyle: 'hand',
  wobble: 1,
});
const handTable = (): TableElement => ({ ...table('t', 0, 0), strokeStyle: 'hand' });

const svgOf = (node: Parameters<typeof toSvgString>[0]) => toSvgString(node);
const low = { idPrefix: 't', detail: 'low' as const };
const full = { idPrefix: 't', detail: 'full' as const };

describe('the detail level', () => {
  test('goes low below 45% and back to full only from 55%', () => {
    expect(detailFor(1, 'full')).toBe('full');
    expect(detailFor(LOW_DETAIL_BELOW, 'full')).toBe('full');
    expect(detailFor(0.44, 'full')).toBe('low');
    expect(detailFor(0.5, 'low')).toBe('low');
    expect(detailFor(0.54, 'low')).toBe('low');
    expect(detailFor(FULL_DETAIL_FROM, 'low')).toBe('full');
    expect(detailFor(0.5, 'full')).toBe('full');
  });
});

describe('low detail', () => {
  test('a hand-drawn box: its plain wobbly stroke instead of ink, and no shading', () => {
    const drawnFull = svgOf(renderShape(handBox(), full) ?? '');
    expect(drawnFull).toContain('data-ink');
    expect(drawnFull).toContain('data-shade');
    const drawnLow = svgOf(renderShape(handBox(), low) ?? '');
    expect(drawnLow).not.toContain('data-ink');
    expect(drawnLow).not.toContain('data-shade');
    expect(drawnLow).toMatch(/data-outline="" d="[^"]+" fill="none" stroke="#e5484d"/);
    // The fill is the same either way.
    const fill = (s: string) => s.match(/data-fill="solid" d="([^"]+)"/)?.[1];
    expect(fill(drawnLow)).toBe(fill(drawnFull));
  });

  test('a hand-drawn line and table: plain strokes instead of ink', () => {
    expect(svgOf(renderShape(handLine(), full) ?? '')).toContain('data-ink');
    const lineLow = svgOf(renderShape(handLine(), low) ?? '');
    expect(lineLow).not.toContain('data-ink');
    expect(lineLow).toContain('stroke-width');
    expect(svgOf(renderTable(handTable(), full))).toContain('data-ink');
    const tableLow = svgOf(renderTable(handTable(), low));
    expect(tableLow).not.toContain('data-ink');
    expect(tableLow).toContain('data-outline');
  });

  test('neat shapes are drawn the same at any detail', () => {
    const neat = rect('n', 0, 0);
    expect(svgOf(renderShape(neat, low) ?? '')).toBe(svgOf(renderShape(neat, full) ?? ''));
  });

  test('without a detail (exports) everything is drawn in full', () => {
    expect(svgOf(renderShape(handBox(), { idPrefix: 't' }) ?? '')).toContain('data-ink');
  });
});

describe('the scene view', () => {
  const doc = (zoom: number): Document => ({
    ...(structuredClone(example) as Document),
    viewport: { x: 0, y: 0, zoom },
    sheets: [],
    elements: [handBox('h'), rect('n', 300, 20)],
  });

  test('draws low detail zoomed out and full detail again zoomed in, redrawing only hand-drawn outlines', () => {
    const dom = new FakeDocument();
    const svg = dom.createElementNS('', 'svg');
    const view = new SceneView(svg as unknown as SVGSVGElement, { idPrefix: 't' });
    const store = createDocumentStore(doc(1));
    view.setSize({ width: 1200, height: 800 });
    view.update(store.document);
    const node = (id: string) => svg.find('data-id', id)[0];
    const neatBefore = node('n');
    expect(node('h')?.find('data-ink')).toHaveLength(1);

    store.setViewport({ x: 0, y: 0, zoom: 0.4 });
    view.update(store.document);
    expect(node('h')?.find('data-ink')).toHaveLength(0);
    expect(node('h')?.find('data-shade')).toHaveLength(0);
    expect(node('n')).toBe(neatBefore); // not redrawn

    // Between the two lines nothing flips.
    store.setViewport({ x: 0, y: 0, zoom: 0.5 });
    view.update(store.document);
    expect(node('h')?.find('data-ink')).toHaveLength(0);

    store.setViewport({ x: 0, y: 0, zoom: 0.6 });
    view.update(store.document);
    expect(node('h')?.find('data-ink')).toHaveLength(1);
    expect(node('n')).toBe(neatBefore);
  });

  test('while the view moves, detail waits: nothing is redrawn under a gesture until it settles', () => {
    vi.useFakeTimers();
    try {
      const svg = new FakeDocument().createElementNS('', 'svg');
      const settled = vi.fn();
      const view = new SceneView(svg as unknown as SVGSVGElement, { idPrefix: 't' }, settled);
      const store = createDocumentStore(doc(1));
      view.setSize({ width: 1200, height: 800 });
      view.update(store.document);
      const node = (id: string) => svg.find('data-id', id)[0];
      const hand = node('h');
      // A pinch from 100% to 30%: across the detail line, the outline stays as drawn.
      for (let zoom = 0.95; zoom > 0.3; zoom -= 0.05) {
        store.setViewport({ x: 0, y: 0, zoom });
        view.update(store.document);
        vi.advanceTimersByTime(16);
        expect(node('h')).toBe(hand);
      }
      expect(hand?.find('data-ink')).toHaveLength(1);
      vi.advanceTimersByTime(SETTLE_MS);
      expect(settled).toHaveBeenCalledTimes(1);
      view.update(store.document);
      expect(node('h')).not.toBe(hand);
      expect(node('h')?.find('data-ink')).toHaveLength(0);
      view.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});
