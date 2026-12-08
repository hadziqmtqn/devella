import { describe, expect, test } from 'vitest';
import { canvasRect } from '../src/render/canvas';
import { covers, laneMargins, PanLayer, restMargins } from '../src/render/pan-layer';
import { FakeDocument } from './fake-dom';

const size = { width: 800, height: 600 };

function canvas() {
  const dom = new FakeDocument();
  const svg = dom.createElementNS('', 'svg');
  const world = dom.createElementNS('', 'g');
  svg.appendChild(world);
  Object.assign(svg, {
    getBoundingClientRect: () => {
      const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(svg.style.transform ?? '');
      const [x, y] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
      return { left: 10 + x, top: 20 + y, width: 800, height: 600 };
    },
  });
  const layer = new PanLayer(svg as unknown as SVGSVGElement, world as unknown as SVGElement);
  const box = () => {
    const el = svg.find('data-layer', 'painted')[0];
    return ['x', 'y', 'width', 'height'].map((name) => Number(el?.getAttribute(name)));
  };
  return { svg, world, layer, box };
}

describe('the pan layer', () => {
  test('margins: a quarter screen while still, a lane of a screen ahead while panning', () => {
    expect(restMargins(size)).toEqual({ left: 200, right: 200, top: 150, bottom: 150 });
    // Content moving left (the view pans right): the margin is on the right.
    expect(laneMargins(size, -30, 0)).toEqual({ left: 100, right: 800, top: 75, bottom: 75 });
    expect(laneMargins(size, 0, 40)).toEqual({ left: 100, right: 100, top: 600, bottom: 75 });
    expect(covers(restMargins(size), 200, -150)).toBe(true);
    expect(covers(restMargins(size), 201, 0)).toBe(false);
  });

  test('a pan moves the painted canvas; a zoom or a settled view paints it again', () => {
    const { svg, world, layer, box } = canvas();
    // The world sits in a box of what the layer paints, which bounds the layer.
    const painted = svg.children[0];
    expect(painted?.tagName).toBe('svg');
    expect(painted?.getAttribute('overflow')).toBe('hidden');
    expect(painted?.children[0]).toBe(world);
    expect(svg.style.overflow).toBe('visible');
    expect(svg.style.willChange).toBe('transform');
    layer.setSize(size);
    const still = { x: 0, y: 0, zoom: 1 };
    expect(layer.show(still, false)).toEqual({ painted: still, repaint: true });
    expect(box()).toEqual([-200, -150, 1200, 900]);
    expect(painted?.getAttribute('viewBox')).toBe('-200 -150 1200 900');

    // Within the margin: moved on the compositor, by whole pixels; the world stays as painted.
    expect(layer.show({ x: -120.4, y: 30.6, zoom: 1 }, true)).toEqual({
      painted: still,
      repaint: false,
    });
    expect(svg.style.transform).toBe('translate(-120px, 31px)');
    // Pointer positions are measured from where the canvas stands, not where it moved.
    expect(canvasRect(svg as unknown as Element)).toEqual({
      left: 10,
      top: 20,
      width: 800,
      height: 600,
    });

    // Past the margin: painted again where the view is, with a lane ahead of the pan.
    const far = { x: -300, y: 30, zoom: 1 };
    expect(layer.show(far, true)).toEqual({ painted: far, repaint: true });
    expect(svg.style.transform).toBe('');
    expect(box()).toEqual([-100, -75, 1700, 750]);

    // A zoom: the world transform follows every frame, the layer only covers the screen...
    const zoomed = { x: -300, y: 30, zoom: 1.2 };
    expect(layer.show(zoomed, true)).toEqual({ painted: zoomed, repaint: true });
    expect(box()).toEqual([0, 0, 800, 600]);
    // ...and the rest of that gesture pans the same way.
    const panned = { x: -310, y: 30, zoom: 1.2 };
    expect(layer.show(panned, true)).toEqual({ painted: panned, repaint: true });
    expect(svg.style.transform).toBe('');

    // Settled: the margins of a still view again.
    expect(layer.show(panned, false)).toEqual({ painted: panned, repaint: false });
    expect(box()).toEqual([-200, -150, 1200, 900]);
    expect(painted?.getAttribute('viewBox')).toBe('-200 -150 1200 900');
    const next = { x: -330, y: 30, zoom: 1.2 };
    expect(layer.show(next, true).repaint).toBe(false);
    expect(svg.style.transform).toBe('translate(-20px, 0px)');

    layer.destroy();
    expect(svg.style.transform).toBe('');
    expect(svg.style.overflow).toBe('');
    expect(svg.children).toEqual([world]);
  });

  test('without a size it only follows the view', () => {
    const { svg, layer } = canvas();
    const a = { x: 5, y: 5, zoom: 1 };
    expect(layer.show(a, true)).toEqual({ painted: a, repaint: true });
    expect(svg.style.transform ?? '').toBe('');
  });
});
