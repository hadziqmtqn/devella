import { describe, expect, test } from 'vitest';
import {
  base64,
  crc32,
  createTranslator,
  type Document,
  defaultScope,
  type Element,
  exportFileName,
  FontEmbedder,
  fitScale,
  fontFaceRule,
  MAX_PIXELS,
  MAX_SIDE,
  mostVisibleSheet,
  renderExportSvg,
  resolveScope,
  type Sheet,
  scopeAvailable,
  slugify,
  toSvgString,
  usedFamilies,
  writePdf,
  writeZip,
  zipEntryName,
} from '../src';
import { pdfString } from '../src/export/pdf';
import {
  type ExportChoice,
  exportOptions,
  FIRST_CHOICE,
  infoText,
  settle,
} from '../src/ui/export-dialog/model';
import { example, rect, textBox } from './fixtures';

const t = createTranslator();

const sheet = (id: string, name: string, x: number, order: number, color = '#fffdf9'): Sheet => ({
  id,
  name,
  x,
  y: 0,
  width: 400,
  height: 300,
  paper: { color, template: 'lined', spacing: 32, lineColor: '#d8d4e8' },
  order,
});

const on = (parentId: string | null, el: Element, z = 0): Element => ({ ...el, parentId, z });

function doc(sheets: Sheet[], elements: Element[], extra: Partial<Document> = {}): Document {
  return {
    ...(structuredClone(example) as Document),
    title: 'Project Plan',
    layout: { mode: 'free', notebookGap: 48 },
    canvas: { color: null, template: 'grid' },
    sheets,
    elements,
    ...extra,
  };
}

const three = () =>
  doc(
    [sheet('p2', 'Page 2', 500, 1), sheet('p1', 'Page 1', 0, 0), sheet('p3', 'Page 3', 1000, 2)],
    [
      on('p1', rect('a', 40, 40, 100, 60)),
      on('p2', rect('b', 10, 20, 50, 50)),
      on(null, rect('loose', 1500, -100, 80, 40)),
    ],
  );

describe('export scope', () => {
  test('this page: the page most in view, else the first in page order', () => {
    const d = three();
    expect(mostVisibleSheet(d, { x: 520, y: 0, width: 300, height: 300 })?.id).toBe('p2');
    expect(mostVisibleSheet(d, { x: -900, y: 0, width: 100, height: 100 })).toBeUndefined();
    const [frame] = resolveScope(d, { scope: 'page', sheet: 'p3' });
    expect(frame?.box).toEqual({ x: 1000, y: 0, width: 400, height: 300 });
    expect(frame?.sheet?.id).toBe('p3');
    expect(resolveScope(d, { scope: 'page' })[0]?.sheet?.id).toBe('p1');
    expect(resolveScope(d, { scope: 'page', sheet: 'gone' })[0]?.sheet?.id).toBe('p1');
  });

  test('all pages: one frame per page, in page order', () => {
    const frames = resolveScope(three(), { scope: 'pages' });
    expect(frames.map((f) => f.sheet?.id)).toEqual(['p1', 'p2', 'p3']);
  });

  test('pages in notebook layout are framed where they are drawn', () => {
    const d = three();
    d.layout = { mode: 'notebook', notebookGap: 48 };
    const frames = resolveScope(d, { scope: 'pages' });
    expect(frames.map((f) => f.box.y)).toEqual([0, 348, 696]);
  });

  test('selection: the blocks with 24 px around them, in their page’s place', () => {
    const [frame] = resolveScope(three(), { scope: 'selection', ids: ['b', 'missing'] });
    expect(frame?.elements?.map((el) => el.id)).toEqual(['b']);
    // Block at 10, 20 on page 2 (drawn at x 500).
    expect(frame?.box).toEqual({ x: 486, y: -4, width: 98, height: 98 });
    expect(resolveScope(three(), { scope: 'selection', ids: [] })).toEqual([]);
  });

  test('whole canvas: every page and loose block, with 48 px around them', () => {
    const [frame] = resolveScope(three(), { scope: 'canvas' });
    expect(frame?.box).toEqual({ x: -48, y: -148, width: 1580 + 96, height: 400 + 96 });
    expect(frame?.sheet).toBeUndefined();
    expect(frame?.elements).toBeUndefined();
  });

  test('selection and canvas frames are whole px, grown outward, so pictures are not stretched', () => {
    // Turned 30°, the block's bounds have fractional edges.
    const turned = { ...on(null, rect('t', 10.25, 20.5, 101.3, 40)), rotation: 30 };
    const d = doc([], [turned]);
    for (const scope of ['selection', 'canvas'] as const) {
      const [frame] = resolveScope(d, { scope, ids: ['t'] });
      const box = frame?.box as { x: number; y: number; width: number; height: number };
      for (const v of Object.values(box)) expect(Number.isInteger(v)).toBe(true);
      // Still around the turned block and its padding.
      const pad = scope === 'selection' ? 24 : 48;
      const a = (30 * Math.PI) / 180;
      const w = 101.3 * Math.cos(a) + 40 * Math.sin(a);
      const cx = 10.25 + 101.3 / 2;
      expect(box.x).toBeLessThanOrEqual(cx - w / 2 - pad);
      expect(box.x + box.width).toBeGreaterThanOrEqual(cx + w / 2 + pad);
      expect(box.x + box.width).toBeLessThan(cx + w / 2 + pad + 1);
    }
  });

  test('nothing to export', () => {
    const empty = doc([], []);
    expect(resolveScope(empty, { scope: 'canvas' })).toEqual([]);
    expect(resolveScope(empty, { scope: 'page' })).toEqual([]);
    expect(resolveScope(empty, { scope: 'pages' })).toEqual([]);
    expect(scopeAvailable(empty, 'canvas', [])).toBe(false);
    expect(scopeAvailable(three(), 'selection', ['a'])).toBe(true);
    expect(scopeAvailable(three(), 'selection', [])).toBe(false);
  });

  test('the scope an export starts with', () => {
    const d = three();
    expect(defaultScope(d, ['a'])).toEqual({ scope: 'selection' });
    expect(defaultScope(d, [], { x: 1000, y: 0, width: 300, height: 300 })).toEqual({
      scope: 'page',
      sheet: 'p3',
    });
    expect(defaultScope(d, [])).toEqual({ scope: 'page', sheet: 'p1' });
    expect(defaultScope(doc([], [rect('x', 0, 0)]), [])).toEqual({ scope: 'canvas' });
  });
});

describe('export SVG', () => {
  const svgOf = (d: Document, ...args: Parameters<typeof resolveScope>[1][]) =>
    args.map((r) => {
      const [frame] = resolveScope(d, r);
      if (!frame) throw new Error('no frame');
      return toSvgString(renderExportSvg(d, frame, { scale: 2 }));
    });

  test('a page: standalone, its view box the page, sized by the scale', () => {
    const [svg] = svgOf(three(), { scope: 'page', sheet: 'p2' });
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="500 0 400 300"/);
    expect(svg).toContain('width="800" height="600"');
    expect(svg).toContain('data-sheet="p2"');
    expect(svg).not.toContain('data-sheet="p1"');
    expect(svg).toContain('data-id="b"');
    expect(svg).not.toContain('data-id="a"');
    expect(svg).toContain('class="paper-lines"');
  });

  test('text is drawn unhinted, as the canvas draws it', async () => {
    const { DESK_STYLE } = await import('../src/render/desk');
    const [page, canvas] = svgOf(three(), { scope: 'page', sheet: 'p1' }, { scope: 'canvas' });
    for (const svg of [page, canvas]) {
      expect(svg).toMatch(/^<svg [^>]*text-rendering="geometricPrecision"/);
    }
    expect(DESK_STYLE).toContain('.devella-canvas{text-rendering:geometricPrecision}');
  });

  test("a hand-drawn solid fill's shading is drawn at 30% opacity, on paper and on a dark desk", () => {
    const shaded: Element = {
      ...rect('s', 20, 20, 160, 100),
      fill: '#fde4ec',
      fillStyle: 'solid',
      strokeStyle: 'hand',
      wobble: 1,
      seed: 7,
    };
    const onPage = doc([sheet('p1', 'Page 1', 0, 0)], [on('p1', shaded)]);
    const onDesk = doc([], [on(null, shaded)], { canvas: { color: '#1b1926', template: 'grid' } });
    const [page] = svgOf(onPage, { scope: 'page', sheet: 'p1' });
    const [desk] = svgOf(onDesk, { scope: 'canvas' });
    for (const svg of [page, desk]) {
      const shade = /<path data-shade=""[^>]*>/.exec(svg ?? '')?.[0];
      expect(shade).toContain('stroke-opacity="0.3"');
    }
  });

  test('every scope carries the watermark, last and at the bottom-right', () => {
    const d = three();
    const svgs = svgOf(
      d,
      { scope: 'page', sheet: 'p1' },
      { scope: 'selection', ids: ['a'] },
      { scope: 'canvas' },
    );
    for (const svg of svgs) {
      expect(svg).toContain('data-layer="watermark"');
      expect(svg).toContain('>Devella</tspan>');
      expect(svg.lastIndexOf('<a ')).toBeGreaterThan(svg.lastIndexOf('data-id='));
    }
    // Page 1 is 400 × 300: where the screen draws it, 16 px in plus the link's padding.
    expect(svgs[0]).toMatch(/<text x="380" y="279"/);
  });

  test('the watermark turns light on dark paper', () => {
    const d = doc([sheet('p', 'P', 0, 0, '#1b1926')], []);
    const [svg] = svgOf(d, { scope: 'page', sheet: 'p' });
    expect(svg).toContain('fill="#ecebf6"');
  });

  test('a canvas export takes its tone from the desk, even with dark paper in its corner', () => {
    // Unlike the screen (#119), export picks the tone from the background it exports: the desk
    // for the canvas scope, whatever page ends up under the corner.
    const d = doc([sheet('p', 'P', 0, 0, '#1b1926')], [], {
      canvas: { color: '#fffdf9', template: 'grid' },
    });
    const [svg] = svgOf(d, { scope: 'canvas' });
    const watermark = svg?.slice(svg.indexOf('data-layer="watermark"')) ?? '';
    expect(watermark).toContain('fill="#2b2840"');
    expect(watermark).not.toContain('fill="#ecebf6"');
  });

  test('selection backgrounds: transparent, paper colour, paper pattern', () => {
    const d = three();
    const [frame] = resolveScope(d, { scope: 'selection', ids: ['a'] });
    if (!frame) throw new Error('no frame');
    const as = (background: 'transparent' | 'paper' | 'pattern') =>
      toSvgString(renderExportSvg(d, frame, { background }));
    const clear = as('transparent');
    expect(clear).not.toContain('class="paper"');
    expect(clear).not.toContain('fill="#fffdf9"');
    const paper = as('paper');
    expect(paper).toContain('fill="#fffdf9"');
    expect(paper).not.toContain('paper-lines');
    const pattern = as('pattern');
    expect(pattern).toContain('class="paper"');
    expect(pattern).toContain('paper-lines');
  });

  test('a cover’s cloth and grain only come with the paper pattern', () => {
    const base = sheet('c', 'Cover', 0, 0);
    const cover: Sheet = {
      ...base,
      paper: { ...base.paper, template: 'cover', texture: 'grain' },
      cover: { color: '#2f4a6d', pattern: 'linen' },
    };
    const d = doc([cover], [on('c', rect('a', 20, 20))]);
    const [frame] = resolveScope(d, { scope: 'selection', ids: ['a'] });
    if (!frame) throw new Error('no frame');
    const as = (background: 'transparent' | 'paper' | 'pattern') =>
      toSvgString(renderExportSvg(d, frame, { background }));
    for (const svg of [as('transparent'), as('paper')]) {
      expect(svg).not.toContain('paper-cover');
      expect(svg).not.toContain('paper-grain');
    }
    expect(as('paper')).toContain('fill="#2f4a6d"');
    expect(as('pattern')).toContain('paper-cover');
    expect(as('pattern')).toContain('paper-grain');
  });

  test('pen strokes and highlights are drawn with the page’s blocks', () => {
    const base = { rotation: 0, z: 0, locked: false };
    const stroke: Element = {
      ...base,
      id: 'ink',
      type: 'stroke',
      parentId: 'p',
      x: 20,
      y: 20,
      tool: 'pen',
      color: '#2b2840',
      size: 3,
      points: [
        [0, 0, 0.5],
        [40, 10, 0.5],
        [80, 0, 0.5],
      ],
    };
    const marker: Element = {
      ...base,
      id: 'mark',
      type: 'highlight',
      parentId: 'p',
      x: 20,
      y: 80,
      color: '#ffe066',
      size: 16,
      opacity: 0.4,
      points: [
        [0, 0],
        [120, 0],
      ],
    };
    const d = doc([sheet('p', 'P', 0, 0)], [stroke, marker]);
    const [svg] = svgOf(d, { scope: 'page', sheet: 'p' });
    expect(svg).toContain('data-id="ink"');
    expect(svg).toContain('data-ink="pen"');
    expect(svg).toContain('data-id="mark"');
    expect(svg).toContain('data-ink="highlighter"');
    expect(svg).not.toContain('data-placeholder');
  });

  test('the whole canvas: the desk with its pattern under the pages and loose blocks', () => {
    const [svg] = svgOf(three(), { scope: 'canvas' });
    expect(svg).toContain('data-layer="desk"');
    expect(svg).toContain('--devella-desk:#efeef5');
    expect(svg).toContain('data-layer="loose"');
    expect(svg).toContain('data-id="loose"');
    for (const id of ['p1', 'p2', 'p3']) expect(svg).toContain(`data-sheet="${id}"`);
  });

  test('fonts the text names, and the watermark’s', () => {
    const d = doc([sheet('p', 'P', 0, 0)], [on('p', textBox('t', 10, 10, 'Hi'))]);
    const [frame] = resolveScope(d, { scope: 'page', sheet: 'p' });
    if (!frame) throw new Error('no frame');
    const families = usedFamilies(renderExportSvg(d, frame));
    expect(families.has('patrick hand')).toBe(true);
    expect(families.has('caveat')).toBe(true);
    const css = toSvgString(renderExportSvg(d, frame, { fontCss: '@font-face{}' }));
    expect(css).toContain('<style>@font-face{}</style>');
  });
});

describe('export fonts', () => {
  test('base64 matches Node', () => {
    for (const length of [0, 1, 2, 3, 4, 5, 100]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 11) & 255);
      expect(base64(bytes)).toBe(btoa(String.fromCharCode(...bytes)));
    }
  });

  test('a rule per used font, each file fetched once', async () => {
    const d = doc([sheet('p', 'P', 0, 0)], [on('p', textBox('t', 10, 10, 'Hi'))]);
    const [frame] = resolveScope(d, { scope: 'page' });
    if (!frame) throw new Error('no frame');
    const node = renderExportSvg(d, frame);
    const fetched: string[] = [];
    const embedder = new FontEmbedder(async (url) => {
      fetched.push(url);
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    });
    const fonts = [
      { name: 'Patrick Hand', url: '/f/patrick.woff2', weight: 400 },
      { name: 'Pacifico', url: '/f/pacifico.woff2' },
      { name: 'Caveat', url: '/f/caveat.woff2', weight: '400 700' },
    ];
    const css = await embedder.css(node, fonts);
    expect(css).toContain('font-family:"Patrick Hand";src:url(data:font/woff2;base64,AQID)');
    expect(css).toContain('font-family:"Caveat"');
    expect(css).not.toContain('Pacifico');
    await embedder.css(node, fonts);
    expect(fetched.sort()).toEqual(['/f/caveat.woff2', '/f/patrick.woff2']);
  });

  test('a rule names the face’s weight, style and range', () => {
    const rule = fontFaceRule(
      { name: 'Kalam', url: 'x.woff2', weight: 700, unicodeRange: 'U+0000-00FF' },
      'data:font/woff2;base64,AA==',
    );
    expect(rule).toBe(
      '@font-face{font-family:"Kalam";src:url(data:font/woff2;base64,AA==);font-weight:700;' +
        'font-style:normal;font-feature-settings:"calt" 0;unicode-range:U+0000-00FF}',
    );
  });
});

describe('export file names', () => {
  test('slugs', () => {
    expect(slugify('Rencana Proyek')).toBe('rencana-proyek');
    expect(slugify("  Café — Ideas' list!! ")).toBe('cafe-ideas-list');
    expect(slugify('日本語')).toBe('');
  });

  test('the title, then the scope', () => {
    const s = sheet('p1', 'Page 1', 0, 0);
    const name = (
      scope: 'page' | 'pages' | 'selection' | 'canvas',
      format: 'png' | 'pdf',
      zip = false,
    ) => exportFileName({ title: 'Project Plan', scope, format, sheet: s, zip }, t);
    expect(name('page', 'png')).toBe('project-plan-page-1.png');
    expect(name('selection', 'png')).toBe('project-plan-selection.png');
    expect(name('pages', 'pdf')).toBe('project-plan-all-pages.pdf');
    expect(name('pages', 'png', true)).toBe('project-plan-all-pages.zip');
    expect(name('canvas', 'png')).toBe('project-plan-canvas.png');
  });

  test('no letters to keep: the untitled name, or the page number', () => {
    const s = { ...sheet('p', '★★', 0, 0) };
    expect(
      exportFileName({ title: '???', scope: 'page', format: 'jpg', sheet: s, index: 2 }, t),
    ).toBe('untitled-page-3.jpg');
  });

  test('pictures in the ZIP are numbered by page', () => {
    expect(zipEntryName(sheet('p', 'Ideas', 0, 0), 0, 'png', t)).toBe('01-ideas.png');
    expect(zipEntryName(sheet('p', 'Ideas', 0, 0), 11, 'jpg', t)).toBe('12-ideas.jpg');
  });
});

describe('PDF writer', () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const page = (width: number, height: number) => ({
    width,
    height,
    jpeg,
    pixelWidth: width * 4,
    pixelHeight: height * 4,
  });

  test('header, a page per picture at its own size, xref and trailer', () => {
    const bytes = writePdf([page(300, 225), page(595.28, 841.89)], { title: 'Project Plan' });
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.endsWith('%%EOF\n')).toBe(true);
    expect(text).toContain('/Type /Pages /Kids [4 0 R 7 0 R] /Count 2');
    expect(text.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(2);
    expect(text).toContain('/MediaBox [0 0 300 225]');
    expect(text).toContain('/MediaBox [0 0 595.28 841.89]');
    expect(text).toContain('/Width 1200 /Height 900');
    expect(text).toContain('/Title (Project Plan)');

    // The cross-reference table points at each object.
    const xrefAt = Number(/startxref\n(\d+)\n/.exec(text)?.[1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe('xref');
    const rows = text.slice(xrefAt).split('\n').slice(2, 12);
    expect(rows).toHaveLength(10);
    rows.slice(1).forEach((row, i) => {
      const offset = Number(row.slice(0, 10));
      expect(text.slice(offset, offset + 8)).toBe(`${i + 1} 0 obj`.padEnd(8, '\n').slice(0, 8));
    });
    expect(text).toContain('/Size 10 /Root 1 0 R');
  });

  test('the picture bytes go in as they are', () => {
    const bytes = writePdf([page(10, 10)]);
    const at = bytes.findIndex((b, i) => b === 0xff && bytes[i + 1] === 0xd8);
    expect([...bytes.subarray(at, at + jpeg.length)]).toEqual([...jpeg]);
    expect(new TextDecoder().decode(bytes)).toContain(`/Length ${jpeg.length}`);
  });

  test('titles outside ASCII are UTF-16', () => {
    expect(pdfString('a(b)')).toBe('(a\\(b\\))');
    expect(pdfString('Café')).toBe('<FEFF00430061006600E9>');
  });

  test('no pages', () => {
    expect(() => writePdf([])).toThrow(RangeError);
  });
});

describe('ZIP writer', () => {
  test('CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  test('stored entries and a central directory', () => {
    const a = new TextEncoder().encode('hello');
    const zip = writeZip([
      { name: '01-page-1.png', data: a, date: new Date(2026, 0, 2, 3, 4, 6) },
      { name: '02-página.png', data: new Uint8Array(0) },
    ]);
    const view = new DataView(zip.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint16(8, true)).toBe(0); // stored
    expect(view.getUint32(14, true)).toBe(crc32(a));
    expect(view.getUint32(18, true)).toBe(5);
    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    const central = view.getUint32(end + 16, true);
    expect(view.getUint32(central, true)).toBe(0x02014b50);
    const text = new TextDecoder().decode(zip);
    expect(text).toContain('02-página.png');
  });
});

describe('picture size', () => {
  test('the scale, lowered past the canvas limits', () => {
    expect(fitScale(400, 300, 2)).toBe(2);
    expect(fitScale(10000, 100, 2)).toBeCloseTo(MAX_SIDE / 10000);
    const k = fitScale(5000, 5000, 3);
    expect(5000 * k * 5000 * k).toBeLessThanOrEqual(MAX_PIXELS + 1);
  });
});

describe('export dialog choices', () => {
  const all = () => true;
  test('transparent only for PNG; fallbacks when a scope has nothing', () => {
    const jpg: ExportChoice = { ...FIRST_CHOICE, format: 'jpg' };
    expect(settle(jpg, all, all).background).toBe('paper');
    const noSelection = (scope: string) => scope !== 'selection';
    expect(settle({ ...FIRST_CHOICE, scope: 'selection' }, noSelection, all).scope).toBe('page');
    const canvasOnly = (scope: string) => scope === 'canvas';
    expect(settle({ ...FIRST_CHOICE, scope: 'pages' }, canvasOnly, all).scope).toBe('canvas');
  });

  test('the page is kept while it is there, and for this scope only', () => {
    const choice: ExportChoice = { ...FIRST_CHOICE, sheet: 'p1' };
    expect(settle(choice, all, (id) => id === 'p1')).toEqual(choice);
    expect(settle(choice, all, () => false)).toEqual(FIRST_CHOICE);
    expect(settle({ ...choice, scope: 'canvas' }, all, all)).not.toHaveProperty('sheet');
  });

  test('options: quality not for PDF, background only for the selection', () => {
    expect(exportOptions({ ...FIRST_CHOICE, format: 'pdf', scope: 'pages' })).toEqual({
      scope: 'pages',
      format: 'pdf',
    });
    expect(exportOptions({ ...FIRST_CHOICE, scope: 'selection' })).toEqual({
      scope: 'selection',
      format: 'png',
      scale: 2,
      background: 'transparent',
    });
  });

  test('the info line', () => {
    const measure = { scope: 'page' as const, pages: 1, width: 400, height: 300 };
    expect(infoText(FIRST_CHOICE, measure, t)).toBe(
      '800 × 600 pixels. A small Devella watermark appears in the bottom-right corner.',
    );
    expect(infoText({ ...FIRST_CHOICE, scope: 'pages' }, { ...measure, pages: 3 }, t)).toContain(
      '3 PNG images in one ZIP file.',
    );
    expect(
      infoText({ ...FIRST_CHOICE, scope: 'pages', format: 'pdf' }, { ...measure, pages: 3 }, t),
    ).toContain('3 pages in one PDF, each at its paper size.');
    expect(infoText(FIRST_CHOICE, null, t)).toBe('Nothing to export yet.');
  });
});
