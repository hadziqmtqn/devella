import { describe, expect, test, vi } from 'vitest';
import { createDocumentStore, type Document, renderText, toSvgString } from '../src';
import {
  hashText,
  lineSeed,
  NATURAL_TILT,
  NATURAL_WAVE,
  NATURAL_WOBBLE,
  naturalAttrs,
  naturalLetters,
} from '../src/handwriting/natural';
import { SETTLE_MS, ViewportMotion } from '../src/render/motion';
import { SceneView } from '../src/render/view';
import { FakeDocument, type FakeElement } from './fake-dom';
import { example, note, rect, textBox } from './fixtures';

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

  test('a line’s seed comes from the block id and its words', () => {
    expect(hashText('abc')).toBe(hashText('abc'));
    expect(lineSeed('el_1', 0, 'hi')).toBe(lineSeed('el_1', 0, 'hi'));
    expect(lineSeed('el_1', 0, 'hi')).not.toBe(lineSeed('el_2', 0, 'hi'));
    expect(lineSeed('el_1', 0, 'hi')).not.toBe(lineSeed('el_1', 1, 'hi'));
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
  test('letters stand upright while panning (the wave stays) and turn once the view settles', () => {
    vi.useFakeTimers();
    try {
      const text = textBox('t', 10, 10, 'Hello');
      const doc: Document = {
        ...(structuredClone(example) as Document),
        viewport: { x: 0, y: 0, zoom: 1 },
        sheets: [],
        elements: [{ ...text, style: { ...text.style, natural: true } }, rect('r', 300, 20)],
      };
      const dom = new FakeDocument();
      const svg = dom.createElementNS('', 'svg');
      const settled = vi.fn();
      const view = new SceneView(svg as unknown as SVGSVGElement, { idPrefix: 't' }, settled);
      const store = createDocumentStore(doc);
      view.setSize({ width: 1200, height: 800 });
      view.update(store.document);
      const line = () => svg.find('data-id', 't')[0]?.find('data-text')[0]?.children[0];
      const shape = svg.find('data-id', 'r')[0];
      expect(line()?.getAttribute('rotate')).toBeTruthy();

      store.setViewport({ x: -5, y: 0, zoom: 1 });
      view.update(store.document);
      expect(line()?.getAttribute('rotate')).toBe(null);
      expect(line()?.getAttribute('dy')).toBeTruthy();
      expect(svg.find('data-id', 'r')[0]).toBe(shape); // other blocks are not redrawn

      vi.advanceTimersByTime(SETTLE_MS + 1);
      expect(settled).toHaveBeenCalledTimes(1);
      view.update(store.document);
      expect(line()?.getAttribute('rotate')).toBeTruthy();
      view.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  test('a trackpad swipe with momentum and stalls switches letters only when it starts and ends', () => {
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

describe('natural letters switch in place', () => {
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
  // The attributes that differ between two snapshots of the same nodes.
  const changes = (
    before: ReturnType<typeof snapshot>,
    after: ReturnType<typeof snapshot>,
  ): string[] => {
    const names = new Set<string>();
    before.forEach(({ attrs }, i) => {
      const now = after[i]?.attrs ?? {};
      for (const key of new Set([...Object.keys(attrs), ...Object.keys(now)])) {
        if (attrs[key] !== now[key]) names.add(key);
      }
    });
    return [...names].sort();
  };

  test('starting and stopping to move keep every node; only `rotate` moves aside and back', () => {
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
      const turned = snapshot(node);
      const angles = node.find('rotate').map((el) => el.getAttribute('rotate'));
      expect(angles.length).toBe(3);

      store.setViewport({ x: -5, y: 0, zoom: 1 });
      view.update(store.document);
      expect(svg.find('data-id', 'n')[0]).toBe(node);
      const upright = snapshot(node);
      expect(upright.map(({ el }) => el)).toEqual(turned.map(({ el }) => el));
      expect(changes(turned, upright)).toEqual(['data-rotate', 'rotate']);
      expect(node.find('rotate')).toHaveLength(0);
      expect(node.find('data-rotate').map((el) => el.getAttribute('data-rotate'))).toEqual(angles);

      vi.advanceTimersByTime(SETTLE_MS + 1);
      view.update(store.document);
      expect(svg.find('data-id', 'n')[0]).toBe(node);
      const settled = snapshot(node);
      expect(settled.map(({ el }) => el)).toEqual(turned.map(({ el }) => el));
      expect(changes(turned, settled)).toEqual([]);
      view.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  test('a block drawn while moving turns in place once the view settles; exports are turned', () => {
    vi.useFakeTimers();
    try {
      const text = textBox('t', 10, 10, 'Hello there');
      const natural = { ...text, style: { ...text.style, natural: true } };
      const doc: Document = {
        ...(structuredClone(example) as Document),
        viewport: { x: 0, y: 0, zoom: 1 },
        sheets: [],
        elements: [],
      };
      const svg = new FakeDocument().createElementNS('', 'svg');
      const view = new SceneView(svg as unknown as SVGSVGElement, { idPrefix: 't' }, () => {});
      const store = createDocumentStore(doc);
      view.setSize({ width: 1200, height: 800 });
      view.update(store.document);
      store.setViewport({ x: -5, y: 0, zoom: 1 });
      view.update(store.document);
      store.change((draft) => draft.addElement(natural));
      view.update(store.document);
      const node = svg.find('data-id', 't')[0] as FakeElement;
      const angles = node.find('data-rotate')[0]?.getAttribute('data-rotate');
      expect(angles).toBeTruthy();
      expect(node.find('rotate')).toHaveLength(0);

      vi.advanceTimersByTime(SETTLE_MS + 1);
      view.update(store.document);
      expect(svg.find('data-id', 't')[0]).toBe(node);
      expect(node.find('rotate')[0]?.getAttribute('rotate')).toBe(angles);
      expect(node.find('data-rotate')).toHaveLength(0);
      expect(toSvgString(renderText(natural))).not.toContain('data-rotate');
      view.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});
