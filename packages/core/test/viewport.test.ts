import { describe, expect, test } from 'vitest';
import {
  clampZoom,
  MAX_ZOOM,
  MIN_ZOOM,
  panBy,
  screenToWorld,
  visibleWorld,
  type WheelInput,
  wheelViewport,
  worldToScreen,
  zoomAt,
} from '../src';

const wheel = (input: Partial<WheelInput>): WheelInput => ({
  deltaX: 0,
  deltaY: 0,
  deltaMode: 0,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  ...input,
});

describe('viewport math', () => {
  test('screen and world points convert both ways', () => {
    const viewport = { x: 100, y: -40, zoom: 2 };
    expect(worldToScreen(viewport, { x: 10, y: 20 })).toEqual({ x: 120, y: 0 });
    expect(screenToWorld(viewport, { x: 120, y: 0 })).toEqual({ x: 10, y: 20 });
  });

  test('zoom stays between 10% and 400%', () => {
    expect([MIN_ZOOM, MAX_ZOOM]).toEqual([0.1, 4]);
    expect(clampZoom(0.01)).toBe(0.1);
    expect(clampZoom(9)).toBe(4);
    expect(clampZoom(1.5)).toBe(1.5);
    expect(clampZoom(Number.NaN)).toBe(1);
  });

  test('zooming keeps the point under the pointer still', () => {
    const viewport = { x: 30, y: 50, zoom: 1.2 };
    const at = { x: 400, y: 300 };
    const under = screenToWorld(viewport, at);
    const zoomed = zoomAt(viewport, at, 2.5);
    expect(zoomed.zoom).toBe(2.5);
    const after = screenToWorld(zoomed, at);
    expect(after.x).toBeCloseTo(under.x, 9);
    expect(after.y).toBeCloseTo(under.y, 9);
  });

  test('zooming past a limit stops at it, and at the limit nothing moves', () => {
    const viewport = { x: 0, y: 0, zoom: 3.5 };
    expect(zoomAt(viewport, { x: 100, y: 100 }, 10).zoom).toBe(4);
    const top = { x: 5, y: 5, zoom: 4 };
    expect(zoomAt(top, { x: 100, y: 100 }, 6)).toBe(top);
  });

  test('pan moves the canvas with the pointer', () => {
    expect(panBy({ x: 1, y: 2, zoom: 3 }, 10, -5)).toEqual({ x: 11, y: -3, zoom: 3 });
  });

  test('the visible world area grows when zoomed out', () => {
    expect(visibleWorld({ x: -100, y: 50, zoom: 0.5 }, 800, 600)).toEqual({
      x: 200,
      y: -100,
      width: 1600,
      height: 1200,
    });
  });
});

describe('the wheel', () => {
  const start = { x: 0, y: 0, zoom: 1 };
  const at = { x: 200, y: 100 };

  test('scrolls vertically, and sideways on a trackpad', () => {
    expect(wheelViewport(start, wheel({ deltaY: 40 }), at)).toEqual({ x: 0, y: -40, zoom: 1 });
    expect(wheelViewport(start, wheel({ deltaX: 15, deltaY: -5 }), at)).toEqual({
      x: -15,
      y: 5,
      zoom: 1,
    });
  });

  test('with Shift scrolls sideways', () => {
    expect(wheelViewport(start, wheel({ deltaY: 40, shiftKey: true }), at)).toEqual({
      x: -40,
      y: 0,
      zoom: 1,
    });
    // A browser that already turned it sideways is left alone.
    expect(wheelViewport(start, wheel({ deltaX: 40, shiftKey: true }), at).x).toBe(-40);
  });

  test('counts lines and pages in pixels', () => {
    expect(wheelViewport(start, wheel({ deltaY: 3, deltaMode: 1 }), at).y).toBe(-48);
    expect(wheelViewport(start, wheel({ deltaY: 1, deltaMode: 2 }), at).y).toBe(-400);
  });

  test('with Ctrl or Cmd, and a pinch, zooms around the pointer', () => {
    const zoomIn = wheelViewport(start, wheel({ deltaY: -10, ctrlKey: true }), at);
    expect(zoomIn.zoom).toBeCloseTo(Math.exp(0.1), 9);
    expect(screenToWorld(zoomIn, at).x).toBeCloseTo(200, 9);
    expect(screenToWorld(zoomIn, at).y).toBeCloseTo(100, 9);

    const zoomOut = wheelViewport(start, wheel({ deltaY: 10, metaKey: true }), at);
    expect(zoomOut.zoom).toBeCloseTo(Math.exp(-0.1), 9);
  });

  test('a mouse-wheel notch zooms by a capped step', () => {
    const notch = wheelViewport(start, wheel({ deltaY: -100, ctrlKey: true }), at);
    expect(notch.zoom).toBeCloseTo(Math.exp(0.4), 9);
    let viewport = start;
    for (let i = 0; i < 50; i++) {
      viewport = wheelViewport(viewport, wheel({ deltaY: 100, ctrlKey: true }), at);
    }
    expect(viewport.zoom).toBe(0.1);
  });
});
