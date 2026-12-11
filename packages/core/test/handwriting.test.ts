import { describe, expect, test, vi } from 'vitest';
import { createDocumentStore, type Document, renderNote, renderText, toSvgString } from '../src';
import { renderExportSvg } from '../src/export/document';
import {
  hashText,
  lineSeed,
  NATURAL_TILT,
  NATURAL_WAVE,
  NATURAL_WOBBLE,
  naturalAttrs,
  naturalLetters,
} from '../src/handwriting/natural';
import { DESK_STYLE } from '../src/render/desk';
import { SETTLE_MS, ViewportMotion } from '../src/render/motion';
import { TEXT_LIGATURES } from '../src/render/text';
import { SceneView } from '../src/render/view';
import { DEFAULT_NOTE, DEFAULT_TEXT } from '../src/text/commands';
import { FakeDocument, type FakeElement } from './fake-dom';
import { example, note, textBox } from './fixtures';

describe('natural handwriting', () => {
  test('the same seed gives the same letters; another seed other letters', () => {
    const a = naturalLetters('Hello world', 24, 42);
    expect(naturalLetters('Hello world', 24, 42)).toEqual(a);
    expect(naturalLetters('Hello world', 24, 43)).not.toEqual(a);
  });

  test('letters lean at most 3°, and sit within the wave and wobble', () => {
    const size = 30;
    const { rotate, offset } = naturalLetters('the quick brown fox jumps over', size, 7);
    expect(rotate).toHaveLength(30);
    for (const r of rotate) expect(Math.abs(r)).toBeLessThanOrEqual(NATURAL_TILT);
    const most = size * (NATURAL_WAVE + NATURAL_WOBBLE) + 0.01;
    for (const y of offset) expect(Math.abs(y)).toBeLessThanOrEqual(most);
    expect(new Set(rotate).size).toBeGreaterThan(5);
  });

  test('dy steps add up to each letter’s offset', () => {
    const { offset } = naturalLetters('wavy', 24, 9);
    const attrs = naturalAttrs('wavy', 24, 9);
    let y = 0;
    const sums = (attrs?.dy ?? '').split(' ').map((d) => {
      y += Number(d);
      return y;
    });
    for (const [i, s] of sums.entries()) expect(s).toBeCloseTo(offset[i] as number, 6);
    expect(naturalAttrs('', 24, 9)).toBe(null);
  });

  test('a line’s seed comes from the block id and the line, not its words', () => {
    expect(hashText('abc')).toBe(hashText('abc'));
    expect(lineSeed('el_1', 0)).toBe(lineSeed('el_1', 0));
    expect(lineSeed('el_1', 0)).not.toBe(lineSeed('el_2', 0));
    expect(lineSeed('el_1', 0)).not.toBe(lineSeed('el_1', 1));
  });

  test('typing a letter leaves the letters before it as they were (#182)', () => {
    const seed = lineSeed('el_1', 0);
    let before = naturalLetters('', 24, seed);
    for (const typed of ['H', 'He', 'Hel', 'Hell', 'Hello', 'Hello ', 'Hello w']) {
      const now = naturalLetters(typed, 24, seed);
      expect(now.rotate.slice(0, -1)).toEqual(before.rotate);
      expect(now.offset.slice(0, -1)).toEqual(before.offset);
      before = now;
    }
    // A different letter in the same place leans differently.
    expect(naturalLetters('Hellp', 24, seed).rotate[4]).not.toBe(before.rotate[4]);
  });

  test('a Natural text box draws each letter turned and moved; a Uniform one does not', () => {
    const uniform = textBox('el_a', 0, 0, 'Hello\nworld');
    const natural = { ...uniform, style: { ...uniform.style, natural: true } };
    const plain = toSvgString(renderText(uniform));
    expect(plain).not.toContain('rotate="');
    const svg = toSvgString(renderText(natural));
    expect(svg.match(/rotate="/g)).toHaveLength(2);
    expect(svg.match(/dy="/g)).toHaveLength(2);
    // The same on every render (and so in every export).
    expect(toSvgString(renderText(structuredClone(natural)))).toBe(svg);
  });
});

describe('natural handwriting while the view moves', () => {
  // Every element under `node`, with its attributes as they are now.
  const snapshot = (node: FakeElement) => {
    const all: { el: FakeElement; attrs: Record<string, string> }[] = [];
    const walk = (el: FakeElement) => {
      all.push({ el, attrs: Object.fromEntries(el.attributes) });
      for (const child of el.children) walk(child);
    };
    walk(node);
    return all;
  };

  test('at 45% and above, letters keep their angles while panning, zooming and settling, in the same nodes', () => {
    vi.useFakeTimers();
    try {
      const card = note('n', 10, 10, 'Plan the **talk**\n☐ write\nsee [ideas](#Ideas) now');
      const doc: Document = {
        ...(structuredClone(example) as Document),
        viewport: { x: 0, y: 0, zoom: 1 },
        sheets: [],
        elements: [{ ...card, style: { ...card.style, natural: true } }],
      };
      const svg = new FakeDocument().createElementNS('', 'svg');
      const view = new SceneView(svg as unknown as SVGSVGElement, { idPrefix: 't' }, () => {});
      const store = createDocumentStore(doc);
      view.setSize({ width: 1200, height: 800 });
      view.update(store.document);
      const node = svg.find('data-id', 'n')[0] as FakeElement;
      const before = snapshot(node);
      expect(node.find('rotate')).toHaveLength(3);

      for (let i = 1; i <= 20; i++) {
        store.setViewport({ x: -5 * i, y: 2 * i, zoom: 1 - i * 0.02 });
        view.update(store.document);
        vi.advanceTimersByTime(16);
        expect(svg.find('data-id', 'n')[0]).toBe(node);
        expect(snapshot(node)).toEqual(before);
      }
      vi.advanceTimersByTime(SETTLE_MS + 1);
      view.update(store.document);
      expect(svg.find('data-id', 'n')[0]).toBe(node);
      expect(snapshot(node)).toEqual(before);
      view.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  test('below 45% the letters stand upright once the view settles, in the same nodes', () => {
    vi.useFakeTimers();
    try {
      const card = note('n', 10, 10, 'Plan the **talk**\n☐ write\nsee [ideas](#Ideas) now');
      const natural = { ...card, style: { ...card.style, natural: true } };
      const doc: Document = {
        ...(structuredClone(example) as Document),
        viewport: { x: 0, y: 0, zoom: 1 },
        sheets: [],
        elements: [natural],
      };
      const svg = new FakeDocument().createElementNS('', 'svg');
      const view = new SceneView(svg as unknown as SVGSVGElement, { idPrefix: 't' }, () => {});
      const store = createDocumentStore(doc);
      view.setSize({ width: 1200, height: 800 });
      view.update(store.document);
      const node = svg.find('data-id', 'n')[0] as FakeElement;
      const turned = snapshot(node);
      const angles = node.find('rotate').map((el) => el.getAttribute('rotate'));
      expect(angles).toHaveLength(3);
      const pinch = (to: number) => {
        const from = store.document.viewport.zoom;
        for (let i = 1; i <= 10; i++) {
          store.setViewport({ x: 0, y: 0, zoom: from + ((to - from) * i) / 10 });
          view.update(store.document);
          vi.advanceTimersByTime(16);
          // Nothing changes under the gesture.
          expect(svg.find('data-id', 'n')[0]).toBe(node);
        }
      };

      // A pinch out to 30%: the letters keep their angles until the view settles.
      pinch(0.3);
      expect(snapshot(node)).toEqual(turned);
      vi.advanceTimersByTime(SETTLE_MS);
      view.update(store.document);
      expect(svg.find('data-id', 'n')[0]).toBe(node);
      const upright = snapshot(node);
      expect(upright.map(({ el }) => el)).toEqual(turned.map(({ el }) => el));
      expect(node.find('rotate')).toHaveLength(0);
      expect(node.find('data-rotate').map((el) => el.getAttribute('data-rotate'))).toEqual(angles);

      // Back in to 100%: upright until settled, then turned again, exactly as before.
      pinch(1);
      expect(snapshot(node)).toEqual(upright);
      vi.advanceTimersByTime(SETTLE_MS);
      view.update(store.document);
      expect(svg.find('data-id', 'n')[0]).toBe(node);
      expect(snapshot(node)).toEqual(turned);
      // Exports keep the angles.
      expect(toSvgString(renderNote(natural))).toContain('rotate="');
      expect(toSvgString(renderNote(natural))).not.toContain('data-rotate');
      view.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  test('a block drawn at low detail turns in place when the view settles above 55%', () => {
    vi.useFakeTimers();
    try {
      const text = textBox('t', 10, 10, 'Hello there');
      const natural = { ...text, style: { ...text.style, natural: true } };
      const doc: Document = {
        ...(structuredClone(example) as Document),
        viewport: { x: 0, y: 0, zoom: 0.3 },
        sheets: [],
        elements: [natural],
      };
      const svg = new FakeDocument().createElementNS('', 'svg');
      const view = new SceneView(svg as unknown as SVGSVGElement, { idPrefix: 't' }, () => {});
      const store = createDocumentStore(doc);
      view.setSize({ width: 1200, height: 800 });
      view.update(store.document);
      const node = svg.find('data-id', 't')[0] as FakeElement;
      const angles = node.find('data-rotate')[0]?.getAttribute('data-rotate');
      expect(angles).toBeTruthy();
      expect(node.find('rotate')).toHaveLength(0);

      store.setViewport({ x: 0, y: 0, zoom: 0.8 });
      view.update(store.document);
      vi.advanceTimersByTime(SETTLE_MS);
      view.update(store.document);
      expect(svg.find('data-id', 't')[0]).toBe(node);
      expect(node.find('rotate')[0]?.getAttribute('rotate')).toBe(angles);
      expect(node.find('data-rotate')).toHaveLength(0);
      view.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  test('a trackpad swipe with momentum and stalls counts as one motion', () => {
    vi.useFakeTimers();
    try {
      const switches: boolean[] = [];
      const motion = new ViewportMotion(null, () => {});
      let viewport = { x: 0, y: 0, zoom: 1 };
      const frame = () => {
        if (motion.step(viewport)) switches.push(motion.moving);
      };
      frame();
      // Finger events, then momentum decaying a little each frame, stalling for 120, 180 and
      // 250 ms on the way (the hand-off to momentum, a busy frame).
      let dy = 30;
      for (let i = 0; dy > 0.3; i++) {
        if (i > 12) dy *= 0.94;
        const wait = i === 14 ? 120 : i === 30 ? 180 : i === 50 ? 250 : 16;
        vi.advanceTimersByTime(wait);
        viewport = { ...viewport, y: viewport.y - dy };
        frame();
      }
      expect(switches).toEqual([true]);
      vi.advanceTimersByTime(SETTLE_MS - 1);
      frame();
      expect(switches).toEqual([true]);
      vi.advanceTimersByTime(1);
      frame();
      expect(switches).toEqual([true, false]);
      motion.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('uniform letters by default, one shape per letter (#184)', () => {
  test('new text and notes are uniform by default; Natural is still a choice (#184)', () => {
    expect(DEFAULT_TEXT.style.natural).toBeUndefined();
    expect(DEFAULT_NOTE.style.natural).toBeUndefined();
  });

  test('contextual alternates are off on the canvas, in the editor and in exports (#184)', () => {
    expect(TEXT_LIGATURES).toBe('no-contextual');
    expect(DESK_STYLE).toContain('font-variant-ligatures:no-contextual');
    const svg = toSvgString(
      renderExportSvg(example as Document, { box: { x: 0, y: 0, width: 100, height: 100 } }),
    );
    expect(svg).toContain('font-variant-ligatures:no-contextual');
  });
});
