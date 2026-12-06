import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  COVER_COLORS,
  COVER_PATTERNS,
  createDocumentStore,
  createEditor,
  type Document,
  englishMessages,
  renderExportSvg,
  renderScene,
  resolveScope,
  type Sheet,
  toSvgString,
  validateDocument,
} from '../src';
import { coverPlate, renderCover } from '../src/notebook/cover';
import { GRAIN_TILE, grainPixels, grainTile, renderGrain } from '../src/notebook/grain';
import { notebookLayout } from '../src/notebook/layout';
import { greyAlphaPng } from '../src/notebook/png';
import { SceneView } from '../src/render/view';
import { ruledAreaAt, sheetRules } from '../src/ruled/rules';
import { FakeDocument, fakeContainer } from './fake-dom';
import { example } from './fixtures';

const ctx = { idPrefix: 't' };

const sheet = (
  template: Sheet['paper']['template'],
  width = 794,
  height = 1123,
  extra: Partial<Sheet> = {},
): Sheet => ({
  id: `sh_${template}`,
  name: template,
  x: 0,
  y: 0,
  width,
  height,
  paper: { color: '#fffdf9', template, spacing: 32, lineColor: '#d6e0ef' },
  order: 0,
  ...extra,
});

const doc = (sheets: Sheet[], title = 'My notebook'): Document => ({
  ...(structuredClone(example) as Document),
  title,
  layout: { mode: 'free', notebookGap: 48 },
  sheets,
  elements: [],
});

/** The y of every horizontal line in path `d` that starts at `x`. */
const linesAt = (d: string, x: number) =>
  [...d.matchAll(/M(-?[\d.]+) (-?[\d.]+)H/g)]
    .filter((m) => Number(m[1]) === x)
    .map((m) => Number(m[2]));

describe('notebook layouts', () => {
  test('Cornell: a title band, Cues at 30% on the left, Notes, and a Summary at the bottom 20%', () => {
    const layout = notebookLayout(sheet('cornell'));
    if (!layout) throw new Error('no layout');
    // Cue divider at 30% of 794 = 238, summary line at 80% of 1123 = 898.
    expect(layout.strong).toContain('M238.5 96V898');
    expect(layout.strong).toContain('M0 898.5H794');
    expect(layout.strong).toContain('M0 96.5H794');
    // Writing lines every 32 px in the body and in the summary.
    const body = linesAt(layout.light, 0);
    expect(body.slice(0, 3)).toEqual([128.5, 160.5, 192.5]);
    expect(body).toContain(930.5);
    const regions = layout.regions;
    expect(regions.map((r) => r.left)).toEqual([28, 594, 16, 254, 16]);
    expect(regions[2]).toMatchObject({ x1: 0, x2: 238, spacing: 32, first: 128.5 });
    expect(regions[3]).toMatchObject({ x1: 238, x2: 794, spacing: 32, first: 128.5 });
    expect(regions[4]).toMatchObject({ y1: 898, first: 930.5, spacing: 32 });
    expect(layout.labels.map((l) => l.key)).toEqual([
      'paper.label.topic',
      'paper.label.date',
      'paper.label.cues',
      'paper.label.notes',
      'paper.label.summary',
    ]);
  });

  test('Daily: date and priority lines, hours 7 to 21, to-dos with boxes, lined notes', () => {
    const layout = notebookLayout(sheet('daily'));
    if (!layout) throw new Error('no layout');
    const hours = layout.labels.filter((l) => l.kind === 'hour');
    expect(hours.map((l) => l.params?.hour)).toEqual(Array.from({ length: 15 }, (_, i) => 7 + i));
    // Hour rows are whole pixels tall, so every hour line and its rule share a pixel.
    const schedule = layout.regions[2];
    expect(Number.isInteger(schedule?.spacing)).toBe(true);
    expect(schedule?.last).toBe((schedule?.first ?? 0) + 14 * (schedule?.spacing ?? 0));
    // Checkboxes: rounded boxes in the to-do column.
    expect(layout.strong.match(/Z/g)?.length).toBeGreaterThan(5);
    expect(layout.regions).toHaveLength(5);
    expect(layout.regions[4]).toMatchObject({ spacing: 32, left: 40 });
  });

  test('Weekly: seven days and notes, 2 columns portrait and 4 landscape, lines every 28 px', () => {
    const portrait = notebookLayout(sheet('weekly'));
    const landscape = notebookLayout(sheet('weekly', 1123, 794));
    if (!portrait || !landscape) throw new Error('no layout');
    for (const layout of [portrait, landscape]) {
      expect(layout.labels.map((l) => l.key).slice(1)).toEqual([
        'paper.label.monday',
        'paper.label.tuesday',
        'paper.label.wednesday',
        'paper.label.thursday',
        'paper.label.friday',
        'paper.label.saturday',
        'paper.label.sunday',
        'paper.label.notes',
      ]);
      expect(layout.regions.slice(1).every((r) => r.spacing === 28)).toBe(true);
      expect(layout.strong.match(/Z/g)).toHaveLength(8);
    }
    const columns = (l: typeof portrait) => new Set(l.labels.slice(1).map((x) => x.x)).size;
    expect(columns(portrait)).toBe(2);
    expect(columns(landscape)).toBe(4);
  });

  test('every word on the paper is in the English catalog', () => {
    for (const t of ['cornell', 'daily', 'weekly'] as const) {
      for (const l of notebookLayout(sheet(t))?.labels ?? []) {
        expect(englishMessages[l.key], l.key).toBeDefined();
      }
    }
  });

  test('other paper has no notebook layout; a layout is laid out once per size', () => {
    for (const t of ['blank', 'lined', 'grid', 'dot', 'cover'] as const) {
      expect(notebookLayout(sheet(t))).toBeNull();
    }
    expect(notebookLayout(sheet('cornell'))).toBe(notebookLayout(sheet('cornell')));
  });
});

describe('text on a notebook layout', () => {
  test('snaps to the lines of the area under the pointer, at that area’s inset', () => {
    const d = doc([sheet('cornell')]);
    expect(ruledAreaAt(d, { x: 100, y: 400 })).toMatchObject({ spacing: 32, left: 16, right: 238 });
    expect(ruledAreaAt(d, { x: 400, y: 400 })).toMatchObject({ left: 254, right: 794 });
    // The title band writes on the title line.
    expect(ruledAreaAt(d, { x: 100, y: 40 })).toMatchObject({ top: 96.5, bottom: 96.5 });
  });

  test('Weekly boxes snap every 28 px; the gap between boxes does not', () => {
    const s = sheet('weekly');
    const d = doc([s]);
    const box = sheetRules(s)[1];
    if (!box) throw new Error('no box');
    expect(ruledAreaAt(d, { x: box.x1 + 20, y: box.y1 + 100 })).toMatchObject({ spacing: 28 });
    expect(ruledAreaAt(d, { x: box.x2 + 7, y: box.y1 + 100 })).toBeNull();
  });
});

describe('drawing the layouts', () => {
  test('on screen and in an export, from the same nodes', () => {
    for (const t of ['cornell', 'daily', 'weekly'] as const) {
      const d = doc([sheet(t)]);
      const screen = toSvgString(renderScene(d, ctx));
      const [frame] = resolveScope(d, { scope: 'page', sheet: `sh_${t}` });
      if (!frame) throw new Error('no frame');
      const exported = toSvgString(renderExportSvg(d, frame, { idPrefix: 't' }));
      const layer = (svg: string) =>
        /<g class="paper-lines"[\s\S]*?<\/g>/.exec(svg)?.[0] ?? 'missing';
      expect(layer(screen)).not.toBe('missing');
      expect(layer(exported)).toBe(layer(screen));
      expect(screen).toContain(`data-template="${t}"`);
    }
  });

  test('labels are translated and lines take the paper’s line colour', () => {
    const svg = toSvgString(renderScene(doc([sheet('daily')]), ctx));
    expect(svg).toContain('>TOP PRIORITY</text>');
    expect(svg).toContain('>21</text>');
    expect(svg).toContain('stroke="#d6e0ef"');
  });
});

describe('covers', () => {
  test('cloth, band and a label plate with the document title', () => {
    const cover = sheet('cover', 794, 1123, { cover: { color: '#3d6b56', pattern: 'linen' } });
    const svg = toSvgString(renderScene(doc([cover], 'Field notes'), ctx));
    expect(svg).toContain('<rect class="paper" width="794" height="1123" fill="#3d6b56"/>');
    expect(svg).toContain('>Field notes</text>');
    expect(svg).toContain('font-weight="700"');
    expect(svg).toContain("font-family=\"'Caveat'");
    expect(svg).toContain('fill="#fbf7ee"');
    // The band 70 px in from the right edge.
    expect(svg).toContain('<rect x="724" width="16" height="1123"');
  });

  test('each pattern draws differently; plain draws none', () => {
    const drawn = COVER_PATTERNS.map((pattern) =>
      toSvgString(
        renderCover(
          sheet('cover', 794, 1123, { cover: { color: '#2f4a6d', pattern } }),
          'T',
          ctx,
        ) ?? { tag: 'g', attrs: {}, children: [] },
      ),
    );
    expect(new Set(drawn).size).toBe(4);
    expect(drawn[0]).not.toContain('<path');
    expect(drawn[2]).toContain('<pattern id="t-cover-sh_cover"');
  });

  test('an untitled document says so; a long title gets smaller to fit the plate', () => {
    const empty = renderCover(sheet('cover'), '  ', ctx);
    expect(toSvgString(empty ?? { tag: 'g', attrs: {}, children: [] })).toContain('>Untitled<');
    const short = coverPlate(794, 1123, 'Notes');
    const long = coverPlate(794, 1123, 'A very long notebook title for the whole year');
    expect(short.fontSize).toBe(64);
    expect(long.fontSize).toBeLessThan(short.fontSize);
    expect(renderCover(sheet('lined'), 'x', ctx)).toBeNull();
  });

  test('six colours and four patterns', () => {
    expect(Object.keys(COVER_COLORS)).toEqual([
      'navy',
      'forest',
      'terracotta',
      'mustard',
      'blush',
      'charcoal',
    ]);
    expect(COVER_PATTERNS).toEqual(['plain', 'linen', 'dots', 'stripes']);
  });

  test('the canvas redraws a cover when the title changes, and only then', () => {
    const dom = new FakeDocument();
    const svg = dom.createElementNS('', 'svg');
    const view = new SceneView(svg as unknown as SVGSVGElement, ctx);
    const store = createDocumentStore(
      doc([sheet('cover'), sheet('lined', 794, 1123, { id: 'p', x: 900 })]),
    );
    view.update(store.document);
    const node = (id: string) => svg.find('data-sheet', id)[0];
    const [cover, page] = [node('sh_cover'), node('p')];
    store.change((draft) => draft.set('title', 'Renamed'));
    view.update(store.document);
    expect(node('sh_cover')).not.toBe(cover);
    expect(node('p')).toBe(page);
    expect((svg.find('data-cover-title')[0] as { text?: string } | undefined)?.text).toBe(
      'Renamed',
    );
  });
});

describe('grain', () => {
  test('a valid PNG tile, the same every time', async () => {
    const png = greyAlphaPng(2, 1, Uint8Array.from([0, 10, 255, 20]));
    expect(Array.from(png.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    // IDAT holds a zlib stream of the rows, each led by its filter byte.
    const at = png.indexOf(0x49, 33); // 'I' of IDAT
    const length = new DataView(png.buffer).getUint32(at - 4);
    const stream = new Blob([png.slice(at + 4, at + 4 + length)])
      .stream()
      .pipeThrough(new DecompressionStream('deflate'));
    const raw = new Uint8Array(await new Response(stream).arrayBuffer());
    expect(Array.from(raw)).toEqual([0, 0, 10, 255, 20]);
    expect(grainPixels()).toEqual(grainPixels());
    expect(grainPixels()).toHaveLength(GRAIN_TILE * GRAIN_TILE * 2);
    expect(grainTile().startsWith('data:image/png;base64,iVBORw0KGgo')).toBe(true);
    expect(() => greyAlphaPng(2, 2, new Uint8Array(3))).toThrow(RangeError);
  });

  test('a grainy page gets the tile as a pattern over its paper; smooth pages none', () => {
    const grainy = sheet('blank', 400, 300, {
      paper: {
        color: '#fffdf9',
        template: 'blank',
        spacing: 24,
        lineColor: '#eee',
        texture: 'grain',
      },
    });
    const node = renderGrain(grainy, ctx);
    const svg = toSvgString(node ?? { tag: 'g', attrs: {}, children: [] });
    expect(svg).toContain('<pattern id="t-grain-sh_blank" width="128" height="128"');
    expect(svg).toContain('<rect width="400" height="300" fill="url(#t-grain-sh_blank)"/>');
    expect(renderGrain(sheet('blank'), ctx)).toBeNull();
    // A cover takes grain too, over its cloth.
    const cover = {
      ...sheet('cover'),
      paper: { ...sheet('cover').paper, texture: 'grain' as const },
    };
    const drawn = toSvgString(renderScene(doc([cover]), ctx));
    expect(drawn.indexOf('paper-grain')).toBeGreaterThan(drawn.indexOf('paper-cover'));
  });
});

describe('page commands', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('texture: grain on, smooth again, each one undo step; the document stays valid', () => {
    const ed = createEditor(fakeContainer().container);
    const id = ed.addSheet({ template: 'cornell' });
    expect(ed.setSheetPaper(id, { texture: 'grain' })).toBe(true);
    expect(ed.getDocument().sheets[0]?.paper.texture).toBe('grain');
    expect(() => validateDocument(structuredClone(ed.getDocument()))).not.toThrow();
    ed.setSheetPaper(id, { texture: null });
    expect(ed.getDocument().sheets[0]?.paper).not.toHaveProperty('texture');
    ed.undo();
    expect(ed.getDocument().sheets[0]?.paper.texture).toBe('grain');
    // A new template keeps the texture.
    ed.setSheetPaper(id, { template: 'weekly' });
    expect(ed.getDocument().sheets[0]?.paper).toMatchObject({
      template: 'weekly',
      texture: 'grain',
    });
  });

  test('cover colour and pattern: only on a cover, one undo step', () => {
    const ed = createEditor(fakeContainer().container);
    const page = ed.addSheet();
    const cover = ed.addCover() as string;
    expect(ed.setSheetCover(page, { color: '#b5563b' })).toBe(false);
    expect(ed.setSheetCover(cover, { color: '#b5563b' })).toBe(true);
    expect(ed.setSheetCover(cover, { color: '#b5563b' })).toBe(false);
    ed.setSheetCover(cover, { pattern: 'dots' });
    expect(ed.getDocument().sheets[0]?.cover).toEqual({ color: '#b5563b', pattern: 'dots' });
    expect(() => validateDocument(structuredClone(ed.getDocument()))).not.toThrow();
    ed.undo();
    expect(ed.getDocument().sheets[0]?.cover).toEqual({ color: '#b5563b', pattern: 'linen' });
  });
});
