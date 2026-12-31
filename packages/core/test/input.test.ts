import { describe, expect, test, vi } from 'vitest';
import { type Gesture, InputController, type Tool, type Viewport } from '../src';
import { HandTool } from '../src/input/hand-tool';
import { pinchViewport, TouchPinch } from '../src/input/touch-pinch';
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
  const dragging = vi.fn();
  const input = new InputController(svg as unknown as SVGSVGElement, {
    getViewport: () => viewport,
    setViewport,
    dragging,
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
    dragging,
    pointer,
    key,
    wheel,
    viewport: () => viewport,
  };
}

describe('hand tool', () => {
  function hand(start?: Viewport) {
    const env = setup(start);
    env.input.register(new HandTool(env.input));
    env.input.setTool('hand');
    return env;
  }

  test('a drag pans with a grab cursor, and the tool stays picked', () => {
    const { svg, input, pointer, viewport } = hand({ x: 0, y: 0, zoom: 2 });
    expect(svg.style.cursor).toBe('grab');
    expect(pointer('pointerdown', 100, 100).defaultPrevented).toBe(true);
    expect(svg.style.cursor).toBe('grabbing');
    pointer('pointermove', 60, 130);
    pointer('pointerup', 60, 130);
    // Screen px: the view follows the pointer whatever the zoom.
    expect(viewport()).toEqual({ x: -40, y: 30, zoom: 2 });
    expect(svg.style.cursor).toBe('grab');
    expect(input.tool).toBe('hand');
  });

  test('one finger pans on a touch screen', () => {
    const { pointer, viewport } = hand();
    pointer('pointerdown', 50, 50, { pointerType: 'touch', isPrimary: true });
    pointer('pointermove', 80, 20, { pointerType: 'touch', isPrimary: true });
    pointer('pointerup', 80, 20, { pointerType: 'touch', isPrimary: true });
    expect(viewport()).toEqual({ x: 30, y: -30, zoom: 1 });
  });

  test('Esc during the drag puts the view back', () => {
    const { pointer, key, viewport } = hand();
    pointer('pointerdown', 0, 0);
    pointer('pointermove', 200, 100);
    key('keydown', 'Escape');
    expect(viewport()).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  test('a pan is not a drag of the document: no dragging activity', () => {
    const { pointer, dragging } = hand();
    pointer('pointerdown', 0, 0);
    pointer('pointermove', 40, 40);
    pointer('pointerup', 40, 40);
    expect(dragging).not.toHaveBeenCalled();
  });

  test('a drag with another tool still reports dragging', () => {
    const { input, pointer, dragging } = setup();
    const gesture: Gesture = { move() {}, end() {}, cancel() {} };
    input.register({ id: 'move', down: () => gesture });
    input.setTool('move');
    pointer('pointerdown', 0, 0);
    pointer('pointermove', 40, 40);
    expect(dragging).toHaveBeenCalledWith(true);
  });
});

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
    const { svg, win, wheel, viewport } = setup({ x: 0, y: 0, zoom: 1 });
    const gesture = (type: string, scale: number) =>
      svg.dispatch({ type, scale, clientX: 110, clientY: 120, preventDefault() {} });
    gesture('gesturestart', 1);
    gesture('gesturechange', 1.5);
    wheel(100, 100, { deltaY: -40, ctrlKey: true });
    expect(viewport().zoom).toBe(1.5);
    gesture('gesturechange', 2);
    expect(viewport().zoom).toBe(2);
    gesture('gestureend', 2);
    wheel(100, 100, { deltaY: -40, ctrlKey: true });
    expect(viewport().zoom).toBeGreaterThan(2);

    // Its end does not come once the window is left.
    gesture('gesturestart', 1);
    win.dispatch({ type: 'blur' });
    const { zoom } = viewport();
    gesture('gesturechange', 3);
    expect(viewport().zoom).toBe(zoom);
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

describe('two-finger pinch on a touch screen', () => {
  const touch = { pointerType: 'touch' };

  test('the zoom follows the spread; the world point under the midpoint follows the fingers', () => {
    const from = { x: 0, y: 0, zoom: 1 };
    const next = pinchViewport(
      from,
      [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
      [
        { x: 50, y: 150 },
        { x: 250, y: 150 },
      ],
    );
    expect(next.zoom).toBe(2);
    // World (150, 100) was under the first midpoint; it is under the new one, (150, 150).
    expect(150 * next.zoom + next.x).toBe(150);
    expect(100 * next.zoom + next.y).toBe(150);
  });

  test('the zoom stays inside the limits, and two fingers on one spot keep it', () => {
    const at = { x: 10, y: 10 };
    const far = pinchViewport(
      { x: 0, y: 0, zoom: 1 },
      [at, { x: 20, y: 10 }],
      [at, { x: 1000, y: 10 }],
    );
    expect(far.zoom).toBe(4);
    const same = pinchViewport({ x: 0, y: 0, zoom: 1.5 }, [at, at], [at, { x: 50, y: 10 }]);
    expect(same.zoom).toBe(1.5);
  });

  test('a third finger and fingers left after the pinch are ignored; either finger ends it', () => {
    const pinch = new TouchPinch();
    const vp = { x: 0, y: 0, zoom: 1 };
    expect(pinch.down(1, { x: 0, y: 0 }, vp, true)).toBe('press');
    expect(pinch.down(2, { x: 100, y: 0 }, vp, true)).toBe('pinch');
    expect(pinch.down(3, { x: 50, y: 50 }, vp, true)).toBe('ignore');
    expect(pinch.move(3, { x: 60, y: 50 })).toBeNull();
    expect(pinch.move(2, { x: 200, y: 0 })?.zoom).toBe(2);
    pinch.up(1);
    expect(pinch.pinching).toBe(false);
    expect(pinch.ignores(2)).toBe(true);
    expect(pinch.move(2, { x: 250, y: 0 })).toBeNull();
    pinch.up(3);
    pinch.up(2);
    expect(pinch.down(4, { x: 0, y: 0 }, vp, true)).toBe('press');
    expect(pinch.down(5, { x: 10, y: 0 }, vp, false)).toBe('ignore');
  });

  test("the second finger cancels the tool's gesture and pinches, whatever the tool", () => {
    const { input, pointer, viewport } = setup({ x: 0, y: 0, zoom: 1 });
    const log: string[] = [];
    input.register({
      id: 'pen',
      down: () => {
        log.push('down');
        return {
          move: () => log.push('move'),
          end: () => log.push('end'),
          cancel: () => log.push('cancel'),
        };
      },
      hover: () => log.push('hover'),
    });
    input.setTool('pen');
    pointer('pointerdown', 100, 100, touch);
    pointer('pointermove', 105, 100, touch);
    const second = pointer('pointerdown', 200, 100, { ...touch, pointerId: 2 });
    expect(second.defaultPrevented).toBe(true);
    expect(log).toEqual(['down', 'move', 'cancel']);
    expect(input.gesturing).toBe(false);

    // The first finger is at (105, 100): the spread goes from 95 to 190.
    pointer('pointermove', 10, 100, touch);
    pointer('pointermove', 200, 100, { ...touch, pointerId: 2 });
    expect(viewport().zoom).toBeCloseTo(2, 9);
    pointer('pointerup', 200, 100, { ...touch, pointerId: 2 });
    // The finger left down neither draws nor pans; lifted, the next one draws again.
    pointer('pointermove', 50, 100, touch);
    pointer('pointerup', 50, 100, touch);
    expect(log).toEqual(['down', 'move', 'cancel']);
    pointer('pointerdown', 0, 0, touch);
    expect(log.at(-1)).toBe('down');
  });

  test('a finger whose lift was never heard is forgotten by the next fresh touch (#219)', () => {
    const pinch = new TouchPinch();
    const vp = { x: 0, y: 0, zoom: 1 };
    pinch.down(1, { x: 0, y: 0 }, vp, true, true);
    pinch.down(2, { x: 100, y: 0 }, vp, true);
    pinch.up(2); // finger 1's lift is lost
    expect(pinch.down(3, { x: 50, y: 0 }, vp, true, true)).toBe('press');
    expect(pinch.move(3, { x: 300, y: 0 })).toBeNull();
    expect(pinch.ignores(3)).toBe(false);
  });

  test('after a lost lift, one finger draws and does not zoom (#219)', () => {
    const { input, pointer, viewport } = setup({ x: 0, y: 0, zoom: 1 });
    const log: string[] = [];
    input.register({
      id: 'pen',
      down: () => {
        log.push('down');
        return { move: () => log.push('move'), end: () => log.push('end'), cancel: () => {} };
      },
    });
    input.setTool('pen');
    const first = { ...touch, isPrimary: true };
    pointer('pointerdown', 100, 100, first);
    pointer('pointerdown', 200, 100, { ...touch, pointerId: 2 });
    pointer('pointermove', 300, 100, { ...touch, pointerId: 2 });
    expect(viewport().zoom).toBeCloseTo(2, 9);
    pointer('pointerup', 300, 100, { ...touch, pointerId: 2 });
    // Finger 1's pointerup never comes. A fresh finger draws; moving it doesn't zoom.
    log.length = 0;
    pointer('pointerdown', 100, 100, { ...first, pointerId: 3 });
    pointer('pointermove', 400, 100, { ...touch, pointerId: 3 });
    pointer('pointerup', 400, 100, { ...touch, pointerId: 3 });
    expect(log).toEqual(['down', 'move', 'end']);
    expect(viewport().zoom).toBeCloseTo(2, 9);
  });

  test('a lift heard only on the window forgets the finger (#219)', () => {
    const { input, pointer, win, viewport } = setup({ x: 0, y: 0, zoom: 1 });
    const log: string[] = [];
    input.register({
      id: 'pen',
      down: () => {
        log.push('down');
        return { move: () => log.push('move'), end: () => {}, cancel: () => log.push('cancel') };
      },
    });
    input.setTool('pen');
    pointer('pointerdown', 100, 100, touch);
    pointer('pointerdown', 200, 100, { ...touch, pointerId: 2 });
    for (const pointerId of [1, 2])
      win.dispatch({ type: 'pointerup', pointerType: 'touch', pointerId });
    // Neither marked primary: still not a pinch, since both fingers were forgotten.
    log.length = 0;
    pointer('pointerdown', 100, 100, { ...touch, pointerId: 3 });
    pointer('pointermove', 300, 100, { ...touch, pointerId: 3 });
    expect(log).toEqual(['down', 'move']);
    expect(viewport().zoom).toBe(1);
  });

  test("no pinch while a tool keeps the canvas (reading); Safari's gesture events wait for it", () => {
    const { input, pointer, svg, viewport } = setup({ x: 0, y: 0, zoom: 1 });
    input.register({ id: 'read', pans: false, down: () => null });
    input.setTool('read');
    pointer('pointerdown', 100, 100, touch);
    pointer('pointerdown', 200, 100, { ...touch, pointerId: 2 });
    pointer('pointermove', 300, 100, { ...touch, pointerId: 2 });
    expect(viewport().zoom).toBe(1);
    pointer('pointerup', 300, 100, { ...touch, pointerId: 2 });
    pointer('pointerup', 100, 100, touch);

    input.setTool(null);
    const gesture = (type: string, scale: number) =>
      svg.dispatch({ type, scale, clientX: 110, clientY: 120, preventDefault() {} });
    gesture('gesturestart', 1);
    pointer('pointerdown', 100, 100, touch);
    pointer('pointerdown', 200, 100, { ...touch, pointerId: 2 });
    pointer('pointermove', 300, 100, { ...touch, pointerId: 2 });
    gesture('gesturechange', 3);
    expect(viewport().zoom).toBe(2);
  });
});
