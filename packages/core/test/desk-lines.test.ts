import { describe, expect, test } from 'vitest';
import { DESK_MARGIN, deskArea, PAN_ACROSS, PAN_AHEAD, panArea } from '../src/render/desk-lines';

const size = { width: 800, height: 600 };

describe('the area the desk lines cover', () => {
  test('while still: the screen plus a margin of screens, kept while a screen is left', () => {
    const area = deskArea({ x: 0, y: 0, zoom: 1 }, size, null);
    expect(area).toEqual({
      x: -800 * DESK_MARGIN,
      y: -600 * DESK_MARGIN,
      width: 800 * (2 * DESK_MARGIN + 1),
      height: 600 * (2 * DESK_MARGIN + 1),
    });
    expect(deskArea({ x: -2000, y: 0, zoom: 1 }, size, area)).toBe(area);
    expect(deskArea({ x: -3000, y: 0, zoom: 1 }, size, area)).not.toBe(area);
  });

  test('on a long pan: kept to half a screen from its edge, then a strip along the pan', () => {
    const area = deskArea({ x: 0, y: 0, zoom: 1 }, size, null);
    // The view at y = -2,100 shows world y 2,100..2,700, half a screen from the edge at 3,000.
    expect(panArea({ x: 0, y: -2100, zoom: 1 }, size, area)).toBe(area);
    const strip = panArea({ x: 0, y: -2200, zoom: 1 }, size, area);
    expect(strip).toEqual({
      x: -800 * PAN_ACROSS,
      y: 2200 - 600 * PAN_AHEAD,
      width: 800 * (2 * PAN_ACROSS + 1),
      height: 600 * (2 * PAN_AHEAD + 1),
    });
    // Kept for most of the strip ahead, and back the way the pan came.
    expect(panArea({ x: 0, y: -(2200 + 600 * 7), zoom: 1 }, size, strip)).toBe(strip);
    expect(panArea({ x: 0, y: -(2200 - 600 * 7), zoom: 1 }, size, strip)).toBe(strip);
    // Sideways past it: the strip turns.
    const turned = panArea({ x: -2000, y: -2200, zoom: 1 }, size, strip);
    expect(turned.width).toBe(800 * (2 * PAN_AHEAD + 1));
    expect(turned.height).toBe(600 * (2 * PAN_ACROSS + 1));
  });
});
