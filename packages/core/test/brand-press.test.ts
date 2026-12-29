// The press that takes the focus out of the rename field (#333): when it is under way, and when
// what waits for it may go on. The browsers' own order of events is in e2e/rename-press.spec.ts.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type PressWatch, watchPress } from '../src/ui/brand/press';
import { FakeEventTarget } from './fake-dom';

let win: FakeEventTarget;
let watch: PressWatch;
let done: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  vi.useFakeTimers();
  win = new FakeEventTarget();
  watch = watchPress(win as unknown as Window);
  done = vi.fn<() => void>();
});
afterEach(() => {
  vi.useRealTimers();
});

const send = (...types: string[]) => {
  for (const type of types) win.dispatch({ type });
};

test('a mouse: what waits goes on at the click', () => {
  expect(watch.down).toBe(false);
  send('pointerdown', 'mousedown');
  expect(watch.down).toBe(true);
  watch.after(done);
  vi.advanceTimersByTime(1000);
  send('pointerup', 'mouseup');
  expect(done).not.toHaveBeenCalled();
  send('click');
  expect(done).toHaveBeenCalledTimes(1);
  vi.runAllTimers();
  expect(done).toHaveBeenCalledTimes(1);
});

test('a finger: the focus goes at the mousedown that follows its pointerup', () => {
  send('pointerdown', 'pointerup');
  expect(watch.down).toBe(false);
  send('mousedown');
  expect(watch.down).toBe(true);
  watch.after(done);
  send('mouseup', 'click');
  expect(done).toHaveBeenCalledTimes(1);
});

test.each(['pointerup', 'mouseup', 'pointercancel', 'contextmenu'])(
  'no click comes: it goes on after the %s',
  (end) => {
    send('pointerdown', 'mousedown');
    watch.after(done);
    send(end);
    expect(done).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(done).toHaveBeenCalledTimes(1);
    expect(watch.down).toBe(false);
  },
);

test('a release that never came: the mouse is back with no button held', () => {
  send('pointerdown', 'mousedown');
  watch.after(done);
  win.dispatch({ type: 'pointermove', buttons: 1 });
  vi.runAllTimers();
  expect(done).not.toHaveBeenCalled();
  win.dispatch({ type: 'pointermove', buttons: 0 });
  vi.runAllTimers();
  expect(done).toHaveBeenCalledTimes(1);
});

test('stopped, it calls nothing and leaves no listener', () => {
  send('pointerdown', 'mousedown');
  watch.after(done);
  send('mouseup');
  watch.stop();
  vi.runAllTimers();
  send('click');
  expect(done).not.toHaveBeenCalled();
  expect([...win.listeners.values()].every((set) => set.size === 0)).toBe(true);
});
