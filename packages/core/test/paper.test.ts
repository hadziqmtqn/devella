import { describe, expect, test, vi } from 'vitest';
import {
  createDocumentStore,
  type Document,
  deskSpacing,
  renderDesk,
  renderScene,
  type Sheet,
  toSvgString,
} from '../src';
import { luminance } from '../src/color';
import { DESK_BANDS } from '../src/render/desk-lines';
import { SceneView } from '../src/render/view';
import { FakeDocument, type FakeElement } from './fake-dom';
import { example, rect } from './fixtures';

const ctx = { idPrefix: 't' };

const sheet = (id: string, template: Sheet['paper']['template'], x = 0): Sheet => ({
  id,
  name: id,
  x,
  y: 0,
  width: 400,
  height: 300,
  paper: { color: '#fffdf9', template, spacing: 20, lineColor: '#cccccc' },
  order: 0,
});

const doc = (sheets: Sheet[], extra: Partial<Document> = {}): Document => ({
  ...(structuredClone(example) as Document),
  layout: { mode: 'free', notebookGap: 48 },
  sheets,
  elements: [],
  ...extra,
});

describe('paper templates', () => {
  test('grid, dotted and lined pages get their lines as paths; blank gets none', () => {
    const svg = toSvgString(
      renderScene(
        doc([sheet('g', 'grid'), sheet('d', 'dot'), sheet('l', 'lined'), sheet('b', 'blank')]),
        ctx,
      ),
    );
    // Lines are paths: WebKit without a GPU fills a <pattern> on every pan frame.
    expect(svg).not.toContain('t-paper-g');
    expect(svg).not.toContain('t-paper-l');
    // Grid: a line every 20 px each way, on the half pixel, across the whole 400 × 300 page.
    const grid = /<g class="paper-lines" data-template="grid"[^>]*><path d="([^"]*)"/.exec(
      svg,
    )?.[1];
    expect(grid?.startsWith('M0 0.5H400M0 20.5H400')).toBe(true);
    expect(grid?.match(/H400/g)).toHaveLength(15);
    expect(grid?.match(/V300/g)).toHaveLength(20);
    expect(grid).toContain('M380.5 0V300');
    // Dots stay a pattern, with a prefixed id.
    expect(svg).toContain(
      '<pattern id="t-paper-d" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="10" cy="10" r="1.4" fill="#cccccc"/></pattern>',
    );
    expect(svg).toContain('<rect width="400" height="300" fill="url(#t-paper-d)"/>');
    // Lined paper starts below a header band and has a margin line.
    const lined = /data-template="lined"[^>]*><path d="([^"]*)"/.exec(svg)?.[1];
    expect(lined?.startsWith('M0 99.5H400M0 119.5H400')).toBe(true);
    expect(lined?.endsWith('M0 299.5H400')).toBe(true);
    expect(svg).toContain('<path d="M72 0V300" stroke="#f2b8c6" stroke-width="1.2"/>');
    expect(svg.match(/data-template="/g)).toHaveLength(3);
  });

  test('the content group stays the last child of a sheet', () => {
    const node = renderScene(doc([sheet('g', 'grid')]), ctx);
    const sheets = node.children[0] as typeof node;
    const group = sheets.children[0] as typeof node;
    expect((group.children.at(-1) as typeof node).attrs['clip-path']).toBe('url(#t-clip-g)');
  });

  test('zero spacing falls back to plain paper', () => {
    const svg = toSvgString(
      renderScene(
        doc([{ ...sheet('z', 'grid'), paper: { ...sheet('z', 'grid').paper, spacing: 0 } }]),
        ctx,
      ),
    );
    expect(svg).not.toContain('paper-lines');
  });

  test('notebook layout draws sheets stacked by order', () => {
    const a = { ...sheet('a', 'blank', 900), order: 1 };
    const b = { ...sheet('b', 'blank', 0), width: 200, order: 0 };
    const svg = toSvgString(
      renderScene(doc([a, b], { layout: { mode: 'notebook', notebookGap: 40 } }), ctx),
    );
    expect(svg).toContain('<g data-sheet="a" transform="translate(0 340)">');
    expect(svg).toContain('<g data-sheet="b" transform="translate(100 0)">');
  });
});

describe('the canvas background', () => {
  test('grid spacing steps by 5 when zoomed out, lined by 2', () => {
    expect(deskSpacing(1)).toEqual({ minor: 24, major: 120, lined: 32 });
    expect(deskSpacing(0.25)).toEqual({ minor: 30, major: 150, lined: 16 });
    expect(deskSpacing(0.1).minor).toBeCloseTo(12);
    expect(deskSpacing(0).minor).toBe(24);
  });

  test('the theme colour comes from CSS variables', () => {
    const svg = toSvgString(
      renderDesk({ color: null, template: 'grid' }, { x: 0, y: 0, zoom: 1 }, ctx),
    );
    expect(svg).toContain(
      '<rect class="desk" width="100%" height="100%" pointer-events="none" style="fill:var(--devella-desk)"/>',
    );
    expect(svg).toContain(
      '<pattern id="t-desk" width="120" height="120" patternUnits="userSpaceOnUse" patternTransform="translate(0 0)">',
    );
    expect(svg).toContain('style="fill:var(--devella-desk-major)"');
    expect(svg).toContain('fill="url(#t-desk)"');
  });

  test('a chosen colour gets lines that show on it', () => {
    const dark = toSvgString(
      renderDesk({ color: '#2a2738', template: 'dot' }, { x: 0, y: 0, zoom: 1 }, ctx),
    );
    expect(dark).toContain('fill="#2a2738"');
    expect(dark).toContain('<circle fill="rgba(255, 255, 255, 0.18)" cx="12" cy="12" r="1.3"/>');
    const light = toSvgString(
      renderDesk({ color: '#fdf6e7', template: 'lined' }, { x: 0, y: 0, zoom: 1 }, ctx),
    );
    expect(light).toContain('fill="rgba(43, 40, 64, 0.095)"');
    expect(luminance('#fff')).toBeCloseTo(1);
    expect(luminance('tomato')).toBeNull();
  });

  test('blank has only the colour', () => {
    const svg = toSvgString(
      renderDesk({ color: '#eef5ff', template: 'blank' }, { x: 0, y: 0, zoom: 1 }, ctx),
    );
    expect(svg).not.toContain('<pattern');
  });

  function mount(d: Document) {
    const dom = new FakeDocument();
    const svg = dom.createElementNS('', 'svg');
    const view = new SceneView(svg as unknown as SVGSVGElement, ctx);
    const store = createDocumentStore(d);
    view.update(store.document);
    const desk = () => svg.find('data-layer', 'desk')[0] as FakeElement;
    const pattern = () => desk().children.find((el) => el.tagName === 'pattern');
    return { svg, view, store, desk, pattern, draw: () => view.update(store.document) };
  }

  test('sits behind the world, after its theme style', () => {
    const { svg } = mount(doc([]));
    expect(svg.children.map((el) => el.tagName)).toEqual(['style', 'g', 'g']);
    expect(svg.children.map((el) => el.getAttribute('data-layer'))).toEqual([
      null,
      'desk',
      'world',
    ]);
  });

  test('panning moves the pattern and redraws nothing', () => {
    const { store, desk, pattern, draw, view } = mount(doc([sheet('s', 'grid')]));
    const [node, tile] = [desk(), pattern()];
    store.setViewport({ x: 250, y: -10, zoom: 1 });
    draw();
    expect(desk()).toBe(node);
    expect(pattern()).toBe(tile);
    expect(tile?.getAttribute('patternTransform')).toBe('translate(10 110)');
    view.setViewport({ x: 245, y: -10, zoom: 1 });
    expect(tile?.getAttribute('patternTransform')).toBe('translate(5 110)');
    // A new zoom spaces the tile again in the same nodes (WebKit gestures stay tied to them).
    store.setViewport({ x: 0, y: 0, zoom: 2 });
    draw();
    expect(desk()).toBe(node);
    expect(pattern()).toBe(tile);
    expect(pattern()?.getAttribute('width')).toBe('240');
  });

  test('on a screen of known size the pattern is world-space lines in the world group', () => {
    const { svg, store, desk, pattern, draw, view } = mount(doc([]));
    view.setSize({ width: 300, height: 200 });
    draw();
    expect(pattern()).toBeUndefined();
    // The colour stays behind the world; the lines are the world's first layer.
    expect(desk().children.map((el) => el.getAttribute('class'))).toEqual(['desk']);
    const world = svg.find('data-layer', 'world')[0] as FakeElement;
    const group = world.children[0];
    expect(group?.getAttribute('data-layer')).toBe('desk-lines');
    // The colour first, under the lines: it shows past the canvas while a pan moves it.
    const [colour, minor, major] = group?.children ?? [];
    expect(colour?.getAttribute('class')).toBe('desk-area');
    expect(colour?.getAttribute('x')).toBe('-1200');
    // The screen plus four screens each side: x -1200..1500, y -800..1000; a line every 24.
    expect(major?.getAttribute('d')?.startsWith('M-1200 -800V1000M-1080 -800V1000')).toBe(true);
    expect(minor?.getAttribute('d')?.startsWith('M-1176 -800V1000M-1152 -800V1000')).toBe(true);
    expect(minor?.getAttribute('vector-effect')).toBe('non-scaling-stroke');
    expect(minor?.getAttribute('shape-rendering')).toBe('crispEdges');
    expect(minor?.getAttribute('style')).toBe('stroke:var(--devella-desk-minor)');
    // Banded (#137): a minor and a major path per column band (vertical lines), then per row
    // band (horizontal ones). The first column band is x -1200..-900.
    const paths = group?.children.slice(1) ?? [];
    expect(paths).toHaveLength(4 * DESK_BANDS);
    expect(major?.getAttribute('d')).toBe('M-1200 -800V1000M-1080 -800V1000M-960 -800V1000');
    // Each line once, in one band: 113 vertical lines across x -1200..1500, 75 across y -800..1000.
    const all = paths.flatMap((p) => p.getAttribute('d')?.match(/M[^M]+/g) ?? []);
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((l) => l.endsWith('V1000'))).toHaveLength(113);
    expect(all.filter((l) => l.endsWith('H1500'))).toHaveLength(75);

    // Panning and zooming within the area and the spacing step change nothing.
    const d = major?.getAttribute('d');
    store.setViewport({ x: 250, y: -10, zoom: 1.5 });
    draw();
    expect(world.children[0]).toBe(group);
    expect(major?.getAttribute('d')).toBe(d);

    // A new spacing step respaces the lines in the same nodes.
    store.setViewport({ x: 0, y: 0, zoom: 0.3 });
    draw();
    expect(group?.children[2]).toBe(major);
    expect(group?.children.slice(1)).toEqual(paths);
    // 24 x 0.3 = 7.2 px is too dense: every 36 px on screen, 120 in the world.
    const lines = paths.map((p) => p.getAttribute('d')).join('');
    expect(lines).toContain('M0 -2666.67V3333.33M600 -2666.67V3333.33');
    // Another template is another drawing.
    store.change((draft) => draft.set('canvas', { color: null, template: 'dot' }));
    draw();
    expect(group?.children.map((el) => el.tagName)).toEqual(['rect', 'pattern', 'rect']);
    expect(group?.children[1]?.getAttribute('width')).toBe('120');
  });

  test('while the view moves the desk stays as drawn, and is respaced once it settles', () => {
    vi.useFakeTimers();
    try {
      const dom = new FakeDocument();
      const svg = dom.createElementNS('', 'svg');
      let settled = 0;
      const view = new SceneView(svg as unknown as SVGSVGElement, ctx, () => {
        settled += 1;
      });
      const store = createDocumentStore(doc([]));
      view.setSize({ width: 300, height: 200 });
      view.update(store.document);
      const world = svg.find('data-layer', 'world')[0] as FakeElement;
      const major = world.children[0]?.children[2];
      const d = major?.getAttribute('d');
      // A pinch out past the spacing step and a long pan, one gesture.
      for (const [x, zoom] of [
        [-100, 0.8],
        [-400, 0.5],
        [-2000, 0.3],
      ] as const) {
        store.setViewport({ x, y: 0, zoom });
        view.update(store.document);
        expect(major?.getAttribute('d')).toBe(d);
      }
      vi.advanceTimersByTime(300);
      expect(settled).toBe(1);
      view.update(store.document);
      expect(world.children[0]?.children[2]).toBe(major);
      expect(major?.getAttribute('d')).not.toBe(d);
      const lines = world.children[0]?.children.map((p) => p.getAttribute('d') ?? '').join('');
      expect(lines).toContain('M6600 -2666.67V3333.33');
    } finally {
      vi.useRealTimers();
    }
  });

  test('a canvas change redraws the desk', () => {
    const { store, desk, draw } = mount(doc([]));
    store.change((d) => d.set('canvas', { color: '#2a2738', template: 'blank' }));
    draw();
    expect(desk().getAttribute('data-template')).toBe('blank');
    expect(desk().children).toHaveLength(1);
  });

  test('switching layout moves sheets but keeps their element nodes', () => {
    const d = doc([sheet('a', 'grid', 0), { ...sheet('b', 'grid', 600), order: 1 }]);
    d.elements = [{ ...rect('r', 10, 10), parentId: 'b' }];
    const { svg, store, draw } = mount(d);
    const node = svg.find('data-id', 'r')[0];
    store.change((draft) => draft.set('layout', { mode: 'notebook', notebookGap: 48 }));
    draw();
    const b = svg.find('data-sheet', 'b')[0];
    expect(b?.getAttribute('transform')).toBe('translate(0 348)');
    expect(b?.find('data-id', 'r')[0]).toBe(node);
  });
});
