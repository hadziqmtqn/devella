// Asking for the page menu from a page name or a Pages panel row (#249): a right click, a long
// press (no `contextmenu` on iPadOS), Shift + F10 or the menu key; the browser's own menu that
// follows a long press is not a second request, and the click of the lifting finger is swallowed.

import { describe, expect, test } from 'vitest';
import { LONG_PRESS_MS, type Timers } from '../src/context/long-press';
import type { ContextSource } from '../src/context/target';
import { bindMenuRequests, type MenuRequestHost } from '../src/ui/context-menu/requests';
import { FakeEventTarget } from './fake-dom';

function setup(options: { target?: MenuRequestHost['target']; busy?: () => boolean } = {}) {
  let clock = 0;
  const pending = new Map<number, { at: number; fn: () => void }>();
  let next = 0;
  const timers: Timers = {
    setTimeout: (fn, ms) => {
      next += 1;
      pending.set(next, { at: clock + ms, fn });
      return next;
    },
    clearTimeout: (handle) => pending.delete(handle as number),
  };
  const advance = (ms: number) => {
    clock += ms;
    for (const [id, timer] of [...pending]) {
      if (timer.at <= clock) {
        pending.delete(id);
        timer.fn();
      }
    }
  };
  const el = Object.assign(new FakeEventTarget(), {
    ownerDocument: { defaultView: null },
    getBoundingClientRect: () => ({ left: 100, top: 40, right: 200, bottom: 60 }),
  });
  const opened: { sheet: string; x: number; y: number; source: ContextSource }[] = [];
  const stop = bindMenuRequests(el as unknown as HTMLElement, {
    target: options.target ?? (() => ({ sheet: 'p1', el: el as unknown as HTMLElement })),
    open: (sheet, client, source) => opened.push({ sheet, ...client, source }),
    ...(options.busy ? { busy: options.busy } : {}),
    timers,
    now: () => clock,
  });
  return { el, opened, advance, stop };
}

const event = (type: string, extra: Record<string, unknown> = {}) => {
  const e = {
    type,
    button: 0,
    isPrimary: true,
    pointerId: 1,
    pointerType: 'mouse',
    clientX: 0,
    clientY: 0,
    target: null,
    prevented: false,
    stopped: false,
    preventDefault() {
      e.prevented = true;
    },
    stopPropagation() {
      e.stopped = true;
    },
    ...extra,
  };
  return e;
};

const touch = (type: string, x = 30, y = 20) =>
  event(type, { pointerType: 'touch', clientX: x, clientY: y });

describe('page menu requests', () => {
  test('a right click opens the menu where the pointer is, instead of the browser menu', () => {
    const { el, opened } = setup();
    const e = el.dispatch(event('contextmenu', { clientX: 12, clientY: 34 }));
    expect(e.prevented).toBe(true);
    expect(opened).toEqual([{ sheet: 'p1', x: 12, y: 34, source: 'pointer' }]);
  });

  test('a long press opens it once; the click of the lifting finger is swallowed', () => {
    const { el, opened, advance } = setup();
    el.dispatch(touch('pointerdown'));
    advance(LONG_PRESS_MS - 1);
    expect(opened).toHaveLength(0);
    advance(1);
    expect(opened).toEqual([{ sheet: 'p1', x: 30, y: 20, source: 'touch' }]);
    // Android sends its own long-press menu too: not a second one.
    expect(el.dispatch(event('contextmenu')).prevented).toBe(true);
    expect(opened).toHaveLength(1);
    el.dispatch(touch('pointerup'));
    const click = el.dispatch(event('click'));
    expect([click.prevented, click.stopped]).toEqual([true, true]);
    // The next tap is a tap again.
    el.dispatch(touch('pointerdown'));
    el.dispatch(touch('pointerup'));
    expect(el.dispatch(event('click')).prevented).toBe(false);
  });

  test('a long press asks about what the press began on (the browser clears it later)', () => {
    const seen: unknown[] = [];
    const { el, opened, advance } = setup({
      target: (node) => {
        seen.push(node);
        return (node as unknown) === 'row-2' ? { sheet: 'p2', el: {} as HTMLElement } : null;
      },
    });
    const down = touch('pointerdown');
    down.target = 'row-2' as never;
    el.dispatch(down);
    // A shadow root's event loses its target once dispatched.
    down.target = null;
    advance(LONG_PRESS_MS);
    expect(seen).toEqual(['row-2']);
    expect(opened.map((o) => o.sheet)).toEqual(['p2']);
  });

  test('the browser menu coming first opens ours at once, once', () => {
    const { el, opened, advance } = setup();
    el.dispatch(touch('pointerdown'));
    advance(300);
    el.dispatch(event('contextmenu', { clientX: 30, clientY: 20 }));
    advance(LONG_PRESS_MS);
    expect(opened.map((o) => o.source)).toEqual(['touch']);
  });

  test('a finger that moves, lifts early, or drags opens nothing', () => {
    const busy = { now: false };
    const { el, opened, advance } = setup({ busy: () => busy.now });
    el.dispatch(touch('pointerdown'));
    el.dispatch(touch('pointermove', 60, 20));
    advance(LONG_PRESS_MS);
    el.dispatch(touch('pointerup'));
    el.dispatch(touch('pointerdown'));
    advance(200);
    el.dispatch(touch('pointerup'));
    advance(LONG_PRESS_MS);
    busy.now = true;
    el.dispatch(touch('pointerdown'));
    advance(LONG_PRESS_MS);
    expect(opened).toHaveLength(0);
  });

  test('Shift + F10 and the menu key open it under the element', () => {
    const { el, opened } = setup();
    expect(el.dispatch(event('keydown', { key: 'F10', shiftKey: true })).prevented).toBe(true);
    el.dispatch(event('keydown', { key: 'ContextMenu', shiftKey: false }));
    expect(el.dispatch(event('keydown', { key: 'F10', shiftKey: false })).prevented).toBe(false);
    expect(opened).toEqual([
      { sheet: 'p1', x: 108, y: 60, source: 'keyboard' },
      { sheet: 'p1', x: 108, y: 60, source: 'keyboard' },
    ]);
  });

  test('no target (a text field) leaves the browser menu alone', () => {
    const { el, opened, advance } = setup({ target: () => null });
    expect(el.dispatch(event('contextmenu')).prevented).toBe(false);
    el.dispatch(touch('pointerdown'));
    advance(LONG_PRESS_MS);
    expect(opened).toHaveLength(0);
  });

  test('stops listening', () => {
    const { el, opened, stop } = setup();
    stop();
    el.dispatch(event('contextmenu'));
    expect(opened).toHaveLength(0);
  });
});
