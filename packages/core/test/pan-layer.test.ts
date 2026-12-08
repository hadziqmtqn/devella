import { describe, expect, test } from 'vitest';
import { canvasRect } from '../src/render/canvas';
import { covers, laneMargins, PanLayer, restMargins } from '../src/render/pan-layer';

const size = { width: 800, height: 600 };

function canvas() {
  const style: Record<string, string> = {};
  const svg = {
    style,
    getBoundingClientRect: () => {
      const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(style.transform ?? '');
      const [x, y] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
      return { left: 10 + x, top: 20 + y, width: 800, height: 600 };
    },
  };
  return svg as unknown as SVGSVGElement & { style: Record<string, string> };
}

describe('the pan layer', () => {
  test('margins: half a screen while still, a lane of two screens ahead while panning', () => {
    expect(restMargins(size)).toEqual({ left: 400, right: 400, top: 300, bottom: 300 });
    // Content moving left (the view pans right): the margin is on the right.
    expect(laneMargins(size, -30, 0)).toEqual({ left: 200, right: 1600, top: 150, bottom: 150 });
    expect(laneMargins(size, 0, 40)).toEqual({ left: 200, right: 200, top: 1200, bottom: 150 });
    expect(covers(restMargins(size), 400, -300)).toBe(true);
    expect(covers(restMargins(size), 401, 0)).toBe(false);
  });

  test('a pan moves the painted canvas; a zoom or a settled view paints it again', () => {
    const svg = canvas();
    const layer = new PanLayer(svg);
    expect(svg.style.overflow).toBe('visible');
    expect(svg.style.willChange).toBe('transform');
    layer.setSize(size);
    const still = { x: 0, y: 0, zoom: 1 };
    expect(layer.show(still, false)).toEqual({ painted: still, repaint: true });
    expect(svg.style.clipPath).toBe('inset(-300px -400px -300px -400px)');

    // Within the margin: moved on the compositor, by whole pixels; the world stays as painted.
    expect(layer.show({ x: -120.4, y: 30.6, zoom: 1 }, true)).toEqual({
      painted: still,
      repaint: false,
    });
    expect(svg.style.transform).toBe('translate(-120px, 31px)');
    // Pointer positions are measured from where the canvas stands, not where it moved.
    expect(canvasRect(svg)).toEqual({ left: 10, top: 20, width: 800, height: 600 });

    // Past the margin: painted again where the view is, with a lane ahead of the pan.
    const far = { x: -500, y: 30, zoom: 1 };
    expect(layer.show(far, true)).toEqual({ painted: far, repaint: true });
    expect(svg.style.transform).toBe('');
    expect(svg.style.clipPath).toBe('inset(-150px -1600px -150px -200px)');

    // A zoom: the world transform follows every frame, the layer only covers the screen...
    const zoomed = { x: -500, y: 30, zoom: 1.2 };
    expect(layer.show(zoomed, true)).toEqual({ painted: zoomed, repaint: true });
    expect(svg.style.clipPath).toBe('inset(0px 0px 0px 0px)');
    // ...and the rest of that gesture pans the same way.
    const panned = { x: -510, y: 30, zoom: 1.2 };
    expect(layer.show(panned, true)).toEqual({ painted: panned, repaint: true });
    expect(svg.style.transform).toBe('');

    // Settled: the margins of a still view again.
    expect(layer.show(panned, false)).toEqual({ painted: panned, repaint: false });
    expect(svg.style.clipPath).toBe('inset(-300px -400px -300px -400px)');
    const next = { x: -530, y: 30, zoom: 1.2 };
    expect(layer.show(next, true).repaint).toBe(false);
    expect(svg.style.transform).toBe('translate(-20px, 0px)');

    layer.destroy();
    expect(svg.style.transform).toBe('');
    expect(svg.style.overflow).toBe('');
  });

  test('without a size it only follows the view', () => {
    const svg = canvas();
    const layer = new PanLayer(svg);
    const a = { x: 5, y: 5, zoom: 1 };
    expect(layer.show(a, true)).toEqual({ painted: a, repaint: true });
    expect(svg.style.transform ?? '').toBe('');
  });
});
