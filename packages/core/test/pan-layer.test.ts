import { describe, expect, test } from 'vitest';
import { canvasRect } from '../src/render/canvas';
import { covers, PanLayer, restMargins } from '../src/render/pan-layer';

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
  test('margins: a quarter screen all round', () => {
    expect(restMargins(size)).toEqual({ left: 200, right: 200, top: 150, bottom: 150 });
    expect(covers(restMargins(size), 200, -150)).toBe(true);
    expect(covers(restMargins(size), 201, 0)).toBe(false);
  });

  test('a pan moves the painted canvas; a zoom or a settled view paints it again', () => {
    const svg = canvas();
    const layer = new PanLayer(svg);
    expect(svg.style.overflow).toBe('visible');
    expect(svg.style.willChange).toBe('transform');
    layer.setSize(size);
    const still = { x: 0, y: 0, zoom: 1 };
    expect(layer.show(still, false)).toEqual({ painted: still, repaint: true });
    expect(svg.style.clipPath).toBe('inset(-150px -200px -150px -200px)');

    // Within the margin: moved on the compositor, by whole pixels; the world stays as painted.
    expect(layer.show({ x: -120.4, y: 30.6, zoom: 1 }, true)).toEqual({
      painted: still,
      repaint: false,
    });
    expect(svg.style.transform).toBe('translate(-120px, 31px)');
    // Pointer positions are measured from where the canvas stands, not where it moved.
    expect(canvasRect(svg)).toEqual({ left: 10, top: 20, width: 800, height: 600 });

    // Past the margin: drawn where the view is, the layer no larger than the screen...
    const far = { x: -300, y: 30, zoom: 1 };
    expect(layer.show(far, true)).toEqual({ painted: far, repaint: true });
    expect(svg.style.transform).toBe('');
    expect(svg.style.clipPath).toBe('inset(0px 0px 0px 0px)');
    // ...every frame of that gesture.
    const further = { x: -310, y: 30, zoom: 1 };
    expect(layer.show(further, true)).toEqual({ painted: further, repaint: true });
    expect(layer.show(further, false)).toEqual({ painted: further, repaint: false });
    expect(svg.style.clipPath).toBe('inset(-150px -200px -150px -200px)');

    // A zoom: the world transform follows every frame, the layer only covers the screen...
    const zoomed = { x: -300, y: 30, zoom: 1.2 };
    expect(layer.show(zoomed, true)).toEqual({ painted: zoomed, repaint: true });
    expect(svg.style.clipPath).toBe('inset(0px 0px 0px 0px)');
    // ...and the rest of that gesture pans the same way.
    const panned = { x: -310, y: 30, zoom: 1.2 };
    expect(layer.show(panned, true)).toEqual({ painted: panned, repaint: true });
    expect(svg.style.transform).toBe('');

    // Settled: the margins of a still view again.
    expect(layer.show(panned, false)).toEqual({ painted: panned, repaint: false });
    expect(svg.style.clipPath).toBe('inset(-150px -200px -150px -200px)');
    const next = { x: -330, y: 30, zoom: 1.2 };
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
