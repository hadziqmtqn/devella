// Enter and Space on a focused button or link (#285): the keyboard's own control gets them, one
// that was only pressed with the mouse or a finger leaves them to the canvas.

import { describe, expect, test, vi } from 'vitest';
import { InputController } from '../src';
import { ControlKeys, onControl } from '../src/input/controls';
import { bindKeys, type KeyActions } from '../src/selection/keys';
import { FakeDocument, FakeEventTarget } from './fake-dom';

// An element inside one that matches a part of the selector (`button`, `a[href]`…).
const inside = (part: string) => {
  const el: { tagName: string; closest(selector: string): unknown } = {
    tagName: 'SPAN',
    closest: (selector) => (selector.split(', ').includes(part) ? el : null),
  };
  return el;
};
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
  const container = new FakeEventTarget();
  const controls = new ControlKeys();
  const stop = controls.watch(
    Object.assign(container, { ownerDocument: { defaultView: win } }) as unknown as HTMLElement,
  );
  // An event as the page hears it: the window first, the container after it.
  const send = <E extends { type: string }>(event: E): E => {
    win.dispatch(event);
    container.dispatch(event);
    return event;
  };
  return {
    win,
    container,
    stop,
    controls,
    send,
    click: (target: unknown) =>
      send({ type: 'pointerdown', button: 0, composedPath: () => [target] }),
    // Whether the control gets the key.
    takes: (key: string, target: unknown) =>
      controls.takes(send(press(key, target)) as unknown as KeyboardEvent),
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
    click(zoomIn);
    expect(takes(' ', zoomIn)).toBe(false);
    expect(takes(' ', zoomIn)).toBe(false);
    expect(takes('Enter', zoomIn)).toBe(false);
  });

  test('a menu opened with the mouse and closed with Esc hands the focus back as it was', () => {
    const { click, takes } = setup();
    const [more, item] = [button(), inside('[role="menuitem"]')];
    click(more);
    // The menu's own items were not pressed.
    expect(takes('Enter', item)).toBe(true);
    takes('Escape', item);
    expect(takes(' ', more)).toBe(false);
    expect(takes('Enter', more)).toBe(false);
  });

  test('a press on something else takes nothing from the button with the focus', () => {
    const { click, takes } = setup();
    const zoomIn = button();
    takes('Tab', zoomIn);
    click(button());
    click(inside('svg'));
    expect(takes('Enter', zoomIn)).toBe(true);
    expect(takes(' ', zoomIn)).toBe(true);
  });

  test('a right-click takes nothing from the button with the focus, but counts when it moves it', () => {
    const { send, takes } = setup();
    const [zoomIn, zoomOut] = [button(), button()];
    const root = { activeElement: zoomIn };
    for (const el of [zoomIn, zoomOut]) Object.assign(el, { getRootNode: () => root });
    const rightClick = (target: unknown) =>
      send({ type: 'pointerdown', button: 2, composedPath: () => [target] });
    rightClick(zoomIn);
    expect(takes('Enter', zoomIn)).toBe(true);
    expect(takes(' ', zoomIn)).toBe(true);
    rightClick(zoomOut);
    root.activeElement = zoomOut;
    expect(takes(' ', zoomOut)).toBe(false);
  });

  test('from Tab on, a pressed button is the keyboard’s, also back from another page or frame', () => {
    const { click, takes, send } = setup();
    const zoomIn = button();
    // Not with Ctrl, which switches the browser's tabs, and the focus stays.
    click(zoomIn);
    send({ ...press('Tab', zoomIn), ctrlKey: true });
    expect(takes('Enter', zoomIn)).toBe(false);
    // Safari on a Mac goes to buttons with Option + Tab.
    for (const altKey of [false, true]) {
      click(zoomIn);
      expect(takes(' ', zoomIn)).toBe(false);
      send({ ...press('Tab', zoomIn), altKey });
      expect(takes('Enter', zoomIn)).toBe(true);
      expect(takes(' ', zoomIn)).toBe(true);
    }
  });

  test('an arrow key makes the pressed control it moves the focus to the keyboard’s', () => {
    const { win, click, takes, send } = setup();
    const [one, two] = [button(), button()];
    const focus = (target: unknown) => send({ type: 'focusin', composedPath: () => [target] });
    for (const key of ['ArrowLeft', 'Home']) {
      click(two);
      click(one);
      // An arrow can also move the selected note, and the focus stays. A window that comes back to
      // the front gives it to the same button again.
      send(press(key, one));
      win.dispatch({ type: 'blur' });
      focus(one);
      expect(takes('Enter', one)).toBe(false);
      send(press(key, two));
      focus(one);
      expect(takes('Enter', one)).toBe(true);
      expect(takes(' ', one)).toBe(true);
      // The other one was not moved to: a menu's button, say, that gets the focus back on Esc.
      takes('Escape', one);
      focus(two);
      expect(takes(' ', two)).toBe(false);
    }
  });

  test('in a closed shadow root the window sees neither the press nor the button', () => {
    const { win, container, controls } = setup();
    const [host, zoomIn] = [inside('my-app'), button()];
    // The same event, whose path is cut for a listener outside the root.
    let outside = true;
    const send = (event: { type: string }) => {
      const seen = Object.assign(event, { composedPath: () => [outside ? host : zoomIn] });
      outside = true;
      win.dispatch(seen);
      outside = false;
      container.dispatch(seen);
      outside = true;
      return seen as unknown as KeyboardEvent;
    };
    expect(controls.takes(send(press(' ', null)))).toBe(true);
    send({ type: 'pointerdown' });
    expect(controls.takes(send(press(' ', null)))).toBe(false);
    expect(controls.takes(send(press('Enter', null)))).toBe(false);
  });

  test('stopped, nothing listens', () => {
    const { win, container, stop } = setup();
    stop();
    for (const target of [win, container]) {
      expect([...target.listeners.values()].every((set) => set.size === 0)).toBe(true);
    }
  });

  test('onControl: buttons, links and the like', () => {
    const on = (target: unknown) => onControl(press('Tab', target) as unknown as Event);
    expect(on(button())).toBe(true);
    expect(on(inside('a[href]'))).toBe(true);
    expect(on(inside('svg'))).toBe(false);
    expect(on({})).toBe(false);
  });
});

test('Space that presses a control is not the pan key, even over the canvas', () => {
  const doc = new FakeDocument();
  const win = new FakeEventTarget();
  doc.defaultView = win;
  const svg = doc.createElementNS('', 'svg');
  let control = true;
  const input = new InputController(svg as unknown as SVGSVGElement, {
    getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
    setViewport: () => {},
    pressesControl: () => control,
  });
  svg.dispatch({ type: 'pointerenter' });
  expect(win.dispatch(press(' ', button())).defaultPrevented).toBe(false);
  expect(input.spaceHeld).toBe(false);
  control = false;
  expect(win.dispatch(press(' ', button())).defaultPrevented).toBe(true);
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
