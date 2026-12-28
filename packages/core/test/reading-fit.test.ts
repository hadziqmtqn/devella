import { describe, expect, test } from 'vitest';
import { readingViewport } from '../src/reading';
import { standsAtSide } from '../src/ui/reading/side';

const noInsets = () => ({ top: 0, right: 0, bottom: 0, left: 0 });

describe('where reading mode shows the page', () => {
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

  test('in a room narrower than the least size the page is still in its middle', () => {
    const insets = { top: 0, right: 0, bottom: 0, left: 200 };
    const v = readingViewport({ x: 0, y: 0, width: 800, height: 1000 }, 260, 900, insets);
    expect(v.zoom).toBeCloseTo(100 / 800);
    expect(v.x + 400 * v.zoom).toBeCloseTo(230);
  });

  test('insets larger than the canvas give the smallest zoom, not a broken view', () => {
    const insets = { top: 400, right: 400, bottom: 400, left: 400 };
    const v = readingViewport({ x: 0, y: 0, width: 800, height: 1000 }, 300, 300, insets);
    expect(v.zoom).toBe(0.1);
    expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true);
  });
});
