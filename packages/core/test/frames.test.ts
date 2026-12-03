import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FrameLoop } from '../src/render/frames';

describe('FrameLoop', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  // Without a window it draws on a 16 ms timer.
  function loop(waiting = 0) {
    const frames: string[] = [];
    let left = waiting;
    const frameLoop = new FrameLoop(null, {
      draw: (scene) => {
        frames.push(scene ? 'scene' : 'fill');
        left = Math.max(0, left - 1);
        return left > 0;
      },
      drawn: () => frames.push('drawn'),
    });
    return { frames, frameLoop };
  }

  test('draws once per frame, however often it is asked', () => {
    const { frames, frameLoop } = loop();
    frameLoop.request(false);
    frameLoop.request(true);
    frameLoop.request(false);
    expect(frames).toEqual([]);
    vi.advanceTimersByTime(16);
    expect(frames).toEqual(['scene', 'drawn']);
    vi.advanceTimersByTime(100);
    expect(frames).toEqual(['scene', 'drawn']);
  });

  test('a frame only fills, unless the scene was asked for', () => {
    const { frames, frameLoop } = loop();
    frameLoop.request(false);
    vi.advanceTimersByTime(16);
    frameLoop.request(true);
    vi.advanceTimersByTime(16);
    expect(frames).toEqual(['fill', 'drawn', 'scene', 'drawn']);
  });

  test('goes on frame by frame while elements are waiting', () => {
    const { frames, frameLoop } = loop(3);
    frameLoop.request(true);
    vi.advanceTimersByTime(16 * 5);
    expect(frames).toEqual(['scene', 'drawn', 'fill', 'drawn', 'fill', 'drawn']);
  });

  test('cancel drops the frame asked for', () => {
    const { frames, frameLoop } = loop();
    frameLoop.request(true);
    frameLoop.cancel();
    vi.advanceTimersByTime(100);
    expect(frames).toEqual([]);
  });

  test('uses requestAnimationFrame where there is one', () => {
    const callbacks: FrameRequestCallback[] = [];
    const win = {
      requestAnimationFrame: (fn: FrameRequestCallback) => callbacks.push(fn),
      cancelAnimationFrame: () => {},
    } as unknown as Window;
    let drawn = 0;
    const frameLoop = new FrameLoop(win, { draw: () => false, drawn: () => drawn++ });
    frameLoop.request(true);
    frameLoop.request(true);
    expect(callbacks).toHaveLength(1);
    callbacks[0]?.(0);
    expect(drawn).toBe(1);
  });
});
