// Enter and Space on a focused button or link (#285): the keyboard's own control gets them, one
// that was only pressed with the mouse or a finger leaves them to the canvas.

import { describe, expect, test, vi } from 'vitest';
import { InputController } from '../src';
import { ControlKeys, onControl } from '../src/input/controls';
import { bindKeys, type KeyActions } from '../src/selection/keys';
import { FakeDocument, FakeEventTarget } from './fake-dom';

// An element inside `path` ("button", "a[href]"…): `closest` finds any of them.
const inside = (...path: string[]) => ({
  tagName: 'SPAN',
  closest: (selector: string) =>
    selector.split(', ').find((part) => path.includes(part)) === undefined ? null : {},
});
const button = () => inside('button');

const press = (key: string, target: unknown) => ({
  type: 'keydown',
  key,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  isComposing: false,
  composedPath: () => [target],
  defaultPrevented: false,
  preventDefault() {
    this.defaultPrevented = true;
  },
});

function setup() {
  const win = new FakeEventTarget();
  const keys = new ControlKeys();
  const stop = keys.watch(win as unknown as Window);
  return {
    win,
    stop,
    click: () => win.dispatch({ type: 'pointerdown' }),
    // Whether the control gets the key.
    takes: (key: string, target: unknown) =>
      keys.takes(win.dispatch(press(key, target)) as unknown as KeyboardEvent),
  };
}

describe('which control gets Enter and Space', () => {
  test('a button the keyboard moved to gets both; the canvas gets its own', () => {
    const { takes } = setup();
    const zoomIn = button();
    expect(takes('Enter', zoomIn)).toBe(true);
    expect(takes(' ', zoomIn)).toBe(true);
    for (const role of ['summary', '[role="button"]', '[role="menuitem"]', '[role="tab"]']) {
      expect(takes(' ', inside(role))).toBe(true);
    }
    expect(takes('Enter', inside('svg'))).toBe(false);
    expect(takes(' ', null)).toBe(false);
  });

  test('Enter presses a link, Space does not', () => {
    const { takes } = setup();
    const link = inside('a[href]');
    expect(takes('Enter', link)).toBe(true);
    expect(takes(' ', link)).toBe(false);
  });

  test('a button that was only pressed gets neither, however often they come', () => {
    const { click, takes } = setup();
    const zoomIn = button();
    click();
    expect(takes(' ', zoomIn)).toBe(false);
    expect(takes(' ', zoomIn)).toBe(false);
    expect(takes('v', zoomIn)).toBe(false);
    expect(takes('Enter', zoomIn)).toBe(false);
  });

  test('from there the keyboard moves on, and back to it', () => {
    const { click, takes } = setup();
    const [zoomIn, zoomOut] = [button(), button()];
    click();
    takes('Tab', zoomIn);
    expect(takes(' ', zoomOut)).toBe(true);
    takes('Tab', zoomOut);
    expect(takes(' ', zoomIn)).toBe(true);
  });

  test('Tab leaves the page from a pressed button: back on it, it gets the keys', () => {
    const { win, click, takes } = setup();
    const last = button();
    click();
    takes(' ', last);
    // With Alt it switches windows, and the focus stays.
    win.dispatch({ ...press('Tab', last), altKey: true });
    expect(takes('Enter', last)).toBe(false);
    // The keys pressed in the browser's own bars, or in a frame, are not heard here.
    takes('Tab', last);
    expect(takes('Enter', last)).toBe(true);
    click();
    takes('Tab', last);
    expect(takes(' ', last)).toBe(true);
  });

  test('a press after the keyboard counts again; stopped, nothing listens', () => {
    const { win, stop, click, takes } = setup();
    const zoomIn = button();
    expect(takes(' ', zoomIn)).toBe(true);
    click();
    expect(takes(' ', zoomIn)).toBe(false);
    stop();
    expect([...win.listeners.values()].every((set) => set.size === 0)).toBe(true);
  });

  test('onControl: buttons, links and the like', () => {
    const on = (target: unknown) => onControl(press('Tab', target) as unknown as Event);
    expect(on(button())).toBe(true);
    expect(on(inside('a[href]'))).toBe(true);
    expect(on(inside('svg'))).toBe(false);
    expect(on({})).toBe(false);
  });
});

test('Space on a focused button is not the pan key, even over the canvas', () => {
  const doc = new FakeDocument();
  const win = new FakeEventTarget();
  doc.defaultView = win;
  const svg = doc.createElementNS('', 'svg');
  const input = new InputController(svg as unknown as SVGSVGElement, {
    getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
    setViewport: () => {},
  });
  svg.dispatch({ type: 'pointerenter' });
  const zoomIn = button();
  expect(win.dispatch(press(' ', zoomIn)).defaultPrevented).toBe(false);
  expect(input.spaceHeld).toBe(false);
  // Pressed with the mouse, it leaves Space to the canvas.
  win.dispatch({ type: 'pointerdown' });
  expect(win.dispatch(press(' ', zoomIn)).defaultPrevented).toBe(true);
  expect(input.spaceHeld).toBe(true);
  input.destroy();
});

test('Enter types into the selection unless it presses a control', () => {
  const target = new FakeEventTarget();
  const editSelection = vi.fn(() => true);
  let control = true;
  bindKeys(
    target as unknown as EventTarget,
    {
      busy: () => false,
      hasSelection: () => true,
      tool: () => 'select',
      hasTool: () => false,
      pressesControl: () => control,
      editSelection,
    } as unknown as KeyActions,
  );
  expect(target.dispatch(press('Enter', button())).defaultPrevented).toBe(false);
  expect(editSelection).not.toHaveBeenCalled();
  control = false;
  expect(target.dispatch(press('Enter', button())).defaultPrevented).toBe(true);
  expect(editSelection).toHaveBeenCalledOnce();
});
