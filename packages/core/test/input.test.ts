import { describe, expect, test, vi } from 'vitest';
import { type Gesture, InputController, type Tool, type Viewport } from '../src';
import { FakeDocument, type FakeElement, FakeEventTarget } from './fake-dom';

// A canvas at (10, 20) on the page, with a window for key events.
function setup(start: Viewport = { x: 0, y: 0, zoom: 1 }) {
  const doc = new FakeDocument();
  const win = new FakeEventTarget();
  doc.defaultView = win;
  const svg = doc.createElementNS('', 'svg') as FakeElement & Record<string, unknown>;
  const captured = new Set<number>();
  Object.assign(svg, {
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 800, height: 600 }),
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id),
  });
  let viewport = start;
  const setViewport = vi.fn((next: Viewport) => {
    viewport = next;
  });
  const input = new InputController(svg as unknown as SVGSVGElement, {
    getViewport: () => viewport,
    setViewport,
  });

  const pointer = (type: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
    svg.dispatch({
      type,
      clientX: x + 10,
      clientY: y + 20,
      pointerId: 1,
      button: 0,
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    });
  const key = (type: 'keydown' | 'keyup', k: string, target: unknown = svg) =>
    win.dispatch({
      type,
      key: k,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      composedPath: () => [target],
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
    });
  const wheel = (x: number, y: number, extra: Record<string, unknown>) =>
    svg.dispatch({
      type: 'wheel',
      clientX: x + 10,
      clientY: y + 20,
      deltaX: 0,
      deltaY: 0,
      deltaMode: 0,
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    });
  return {
    svg,
    win,
    input,
    captured,
    setViewport,
    pointer,
    key,
    wheel,
    viewport: () => viewport,
  };
}

describe('panning', () => {
  test('Space + drag pans and shows a grab cursor', () => {
    const { svg, key, pointer, viewport, captured } = setup();
    pointer('pointerenter', 0, 0);
    const space = key('keydown', ' ');
    expect(space.defaultPrevented).toBe(true); // no page scroll
    expect(svg.style.cursor).toBe('grab');

    expect(pointer('pointerdown', 100, 100).defaultPrevented).toBe(true);
    expect(captured.has(1)).toBe(true);
    expect(svg.style.cursor).toBe('grabbing');
    pointer('pointermove', 130, 90);
    pointer('pointermove', 150, 120);
    expect(viewport()).toEqual({ x: 50, y: 20, zoom: 1 });
    pointer('pointerup', 150, 120);
    expect(svg.style.cursor).toBe('grab');
    key('keyup', ' ');
    expect(svg.style.cursor).toBe('');
  });

  test('a drag without Space does not pan', () => {
    const { pointer, setViewport } = setup();
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 200, 200);
    pointer('pointerup', 200, 200);
    expect(setViewport).not.toHaveBeenCalled();
  });

  test('the middle button pans whatever the tool', () => {
    const { pointer, viewport } = setup({ x: 5, y: 5, zoom: 2 });
    pointer('pointerdown', 0, 0, { button: 1 });
    pointer('pointermove', -40, 10);
    pointer('pointerup', -40, 10);
    expect(viewport()).toEqual({ x: -35, y: 15, zoom: 2 });
  });

  test('Esc during a pan puts the view back', () => {
    const { pointer, key, viewport, captured } = setup();
    key('keydown', ' ');
    pointer('pointerdown', 0, 0);
    pointer('pointermove', 300, 300);
    key('keydown', 'Escape');
    expect(viewport()).toEqual({ x: 0, y: 0, zoom: 1 });
    expect(captured.size).toBe(0);
    pointer('pointermove', 400, 400);
    expect(viewport()).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  test('Space typed into a text field is left alone', () => {
    const { key, input } = setup();
    const field = { tagName: 'TEXTAREA', isContentEditable: false };
    const event = key('keydown', ' ', field);
    expect(event.defaultPrevented).toBe(false);
    expect(input.spaceHeld).toBe(false);
    key('keydown', ' ', { tagName: 'DIV', isContentEditable: true });
    expect(input.spaceHeld).toBe(false);
  });

  test('Space away from the canvas does not stop the page from scrolling', () => {
    const { key, input } = setup();
    expect(key('keydown', ' ').defaultPrevented).toBe(false);
    expect(input.spaceHeld).toBe(true);
  });

  test('leaving the window lets go of Space', () => {
    const { key, win, input } = setup();
    key('keydown', ' ');
    win.dispatch({ type: 'blur' });
    expect(input.spaceHeld).toBe(false);
  });
});

describe('the wheel and pinch', () => {
  test('the wheel pans and never scrolls the page', () => {
    const { wheel, viewport } = setup();
    const event = wheel(0, 0, { deltaX: 4, deltaY: 30 });
    expect(event.defaultPrevented).toBe(true);
    expect(viewport()).toEqual({ x: -4, y: -30, zoom: 1 });
  });

  test('Ctrl + wheel zooms around the pointer, in canvas coordinates', () => {
    const { wheel, viewport } = setup();
    wheel(300, 200, { deltaY: -40, ctrlKey: true });
    const { x, y, zoom } = viewport();
    expect(zoom).toBeCloseTo(Math.exp(0.4), 9);
    expect((300 - x) / zoom).toBeCloseTo(300, 9);
    expect((200 - y) / zoom).toBeCloseTo(200, 9);
  });

  test("Safari's pinch gesture zooms from where it started; its ctrl + wheel is ignored", () => {
    const { svg, wheel, viewport } = setup({ x: 0, y: 0, zoom: 1 });
    const gesture = (type: string, scale: number) =>
      svg.dispatch({ type, scale, clientX: 110, clientY: 120, preventDefault() {} });
    gesture('gesturestart', 1);
    gesture('gesturechange', 1.5);
    wheel(100, 100, { deltaY: -40, ctrlKey: true });
    gesture('gesturechange', 2);
    expect(viewport().zoom).toBe(2);
    gesture('gestureend', 2);
    wheel(100, 100, { deltaY: -40, ctrlKey: true });
    expect(viewport().zoom).toBeGreaterThan(2);
  });
});

describe('tools', () => {
  function recordingTool(): Tool & { log: string[] } {
    const log: string[] = [];
    return {
      id: 'probe',
      cursor: 'crosshair',
      log,
      down(p) {
        log.push(`down ${p.world.x},${p.world.y}${p.shift ? ' shift' : ''}`);
        const gesture: Gesture = {
          move: (q) => log.push(`move ${q.world.x},${q.world.y}`),
          end: (q) => log.push(`end ${q.screen.x},${q.screen.y}`),
          cancel: () => log.push('cancel'),
        };
        return gesture;
      },
      hover: (p) => log.push(`hover ${p.world.x},${p.world.y}`),
      activate: () => log.push('activate'),
      deactivate: () => log.push('deactivate'),
    };
  }

  test('the active tool gets presses in world coordinates and owns the drag', () => {
    const { input, pointer, svg } = setup({ x: 100, y: 0, zoom: 2 });
    const tool = recordingTool();
    input.register(tool);
    input.setTool('probe');
    expect(input.tool).toBe('probe');
    expect(svg.style.cursor).toBe('crosshair');
    pointer('pointermove', 100, 40);
    pointer('pointerdown', 120, 40, { shiftKey: true });
    pointer('pointermove', 140, 60);
    pointer('pointermove', 140, 60, { pointerId: 2 }); // another finger: not this gesture
    pointer('pointerup', 140, 60);
    expect(tool.log).toEqual([
      'activate',
      'hover 0,20',
      'down 10,20 shift',
      'move 20,30',
      'end 140,60',
    ]);
  });

  test('Space wins over the tool, and switching tools cancels a drag', () => {
    const { input, pointer, key } = setup();
    const tool = recordingTool();
    input.register(tool);
    input.setTool('probe');
    key('keydown', ' ');
    pointer('pointerdown', 0, 0);
    pointer('pointerup', 0, 0);
    key('keyup', ' ');
    expect(tool.log).toEqual(['activate']);

    pointer('pointerdown', 0, 0);
    input.setTool(null);
    expect(tool.log).toEqual(['activate', 'down 0,0', 'cancel', 'deactivate']);
    expect(() => input.setTool('nope')).toThrow('Unknown tool');
  });

  test('a lost pointer cancels the gesture; destroy removes every listener', () => {
    const { input, pointer, svg, win } = setup();
    const tool = recordingTool();
    input.register(tool);
    input.setTool('probe');
    pointer('pointerdown', 0, 0);
    pointer('pointercancel', 0, 0);
    expect(tool.log.at(-1)).toBe('cancel');
    input.destroy();
    const count = (target: FakeEventTarget) =>
      [...target.listeners.values()].reduce((sum, set) => sum + set.size, 0);
    expect(count(svg)).toBe(0);
    expect(count(win)).toBe(0);
  });
});
