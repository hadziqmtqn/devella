import { describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  createTranslator,
  renderWatermark,
  toneOfColor,
  toSvgString,
  WATERMARK_HREF,
  WATERMARK_NAME,
} from '../src';
import { type FakeElement, fakeContainer } from './fake-dom';
import { example } from './fixtures';

const watermarkOf = (root: FakeElement) => {
  const host = root.find('data-devella-watermark')[0];
  if (!host?.shadow) throw new Error('no watermark with a shadow root');
  const [style, link] = host.shadow.children as [FakeElement, FakeElement];
  return { host, style, link, text: link.children.map((span) => span.textContent).join(' ') };
};

describe('watermark on the canvas', () => {
  test('every editor mounts it, with the link and "made with Devella"', () => {
    const { container, root } = fakeContainer();
    createEditor(container);
    const { link, text } = watermarkOf(root);
    expect(link.tagName).toBe('a');
    expect(link.getAttribute('href')).toBe(WATERMARK_HREF);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('aria-label')).toBe('Made with Devella (opens in a new tab)');
    expect(text).toBe('made with Devella');
  });

  test('its styles pin it bottom-right and win over host CSS', () => {
    const { container, root } = fakeContainer();
    createEditor(container);
    const css = watermarkOf(root).style.textContent;
    expect(css).toContain(':host {');
    expect(css).toContain('inset: auto 16px 16px auto !important;');
    for (const rule of ['display: block', 'visibility: visible', 'opacity: 1', 'all: initial']) {
      expect(css).toContain(`${rule} !important;`);
    }
    // Only the link takes the pointer; the rest of the corner stays canvas.
    expect(css).toContain('pointer-events: none !important;');
    expect(css).toMatch(/a \{[^}]*pointer-events: auto;/);
  });

  test('messages translate "made with", but the name stays', () => {
    const { container, root } = fakeContainer();
    createEditor(container, {
      locale: 'id',
      messages: { 'watermark.madeWith': 'dibuat dengan', 'watermark.linkLabel': '' },
    });
    expect(watermarkOf(root).text).toBe(`dibuat dengan ${WATERMARK_NAME}`);

    const emptied = fakeContainer();
    createEditor(emptied.container, { messages: { 'watermark.madeWith': '' } });
    expect(watermarkOf(emptied.root).text).toContain(WATERMARK_NAME);
  });

  test('ink follows the canvas colour', () => {
    vi.useFakeTimers();
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: example });
    const { link } = watermarkOf(root);
    expect(link.getAttribute('data-tone')).toBe('light');

    editor.load({ ...example, canvas: { ...example.canvas, color: '#1b1926' } });
    vi.advanceTimersByTime(20); // without requestAnimationFrame, the editor draws on a timer
    expect(link.getAttribute('data-tone')).toBe('dark');

    editor.load({ ...example, canvas: { ...example.canvas, color: '#fffdf9' } });
    vi.advanceTimersByTime(20);
    expect(link.getAttribute('data-tone')).toBe('light');
    editor.destroy();
    vi.useRealTimers();
  });
});

describe('toneOfColor', () => {
  test.each([
    ['#efeef5', 'light'],
    ['#fff', 'light'],
    ['#1b1926', 'dark'],
    ['#000000ff', 'dark'],
    ['rgb(27, 25, 38)', 'dark'],
    ['rgba(239, 238, 245, 1)', 'light'],
    ['rgb(27 25 38 / 50%)', 'dark'],
  ])('%s is %s', (color, tone) => {
    expect(toneOfColor(color)).toBe(tone);
  });

  test.each(['transparent', 'rgba(0, 0, 0, 0)', '#0000', 'not a colour', ''])(
    '%s has no tone',
    (color) => {
      expect(toneOfColor(color)).toBeNull();
    },
  );
});

describe('renderWatermark (export, no DOM)', () => {
  const frame = { x: 10, y: 20, width: 800, height: 600 };

  test('draws "made with Devella" with the link where the screen draws it, bottom-right', () => {
    const svg = toSvgString(renderWatermark(frame, 'light'));
    expect(svg).toMatch(/^<a data-layer="watermark" href="[^"]+" target="_blank">/);
    expect(svg).toContain(`href="${WATERMARK_HREF}"`);
    // 16 px margin, then the screen's 4 × 2 px padding, on the name's baseline 3 px up.
    expect(svg).toContain('x="790" y="599" text-anchor="end" fill="#2b2840" fill-opacity="0.5"');
    expect(svg).toContain('>made with</tspan>');
    // The screen's 5 px gap between the label and the name.
    expect(svg).toMatch(/<tspan [^>]*dx="5"[^>]*>Devella<\/tspan>/);
    expect(svg).toContain('>Devella</tspan>');
  });

  test('uses light ink on a dark export and translated text', () => {
    const t = createTranslator({ messages: { 'watermark.madeWith': 'dibuat dengan' } });
    const svg = toSvgString(renderWatermark(frame, 'dark', t));
    expect(svg).toContain('fill="#ecebf6"');
    expect(svg).toContain('>dibuat dengan</tspan>');
  });

  test('keeps the name when "made with" is translated to nothing', () => {
    const t = createTranslator({ messages: { 'watermark.madeWith': '' } });
    const svg = toSvgString(renderWatermark(frame, 'light', t));
    expect(svg).not.toContain('made with');
    expect(svg).not.toContain('dx=');
    expect(svg).toContain('>Devella</tspan>');
  });
});
