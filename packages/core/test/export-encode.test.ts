// Exports are encoded in a worker (#311), and by the canvas itself where there is none for them.

import { afterEach, describe, expect, test, vi } from 'vitest';
import { encodeCanvas } from '../src/export/encode';

const MADE = new Blob(['worker'], { type: 'image/png' });
const PLAIN = new Blob(['canvas'], { type: 'image/png' });

type Answer = (worker: FakeWorker) => void;
interface FakeWorker {
  onmessage?(event: { data: Blob | null }): void;
  onmessageerror?(): void;
  onerror?(event: { preventDefault(): void }): void;
}

/** A window whose workers do `answer` with what they are sent, and a canvas to encode there. */
function page(answer: Answer) {
  const sent: { message: unknown; transfer: unknown }[] = [];
  const urls = new Set<string>();
  const running = new Set<unknown>();
  const bitmap = { width: 8, height: 6, close: vi.fn() };
  const win = {
    Blob,
    OffscreenCanvas: class {},
    createImageBitmap: vi.fn(async () => bitmap),
    URL: {
      createObjectURL: () => {
        urls.add('blob:1');
        return 'blob:1';
      },
      revokeObjectURL: (url: string) => void urls.delete(url),
    },
    Worker: class implements FakeWorker {
      onmessage?: FakeWorker['onmessage'];
      onmessageerror?: FakeWorker['onmessageerror'];
      onerror?: FakeWorker['onerror'];
      constructor(url: string) {
        expect(urls.has(url)).toBe(true);
        running.add(this);
      }
      postMessage(message: unknown, transfer: unknown) {
        sent.push({ message, transfer });
        queueMicrotask(() => answer(this));
      }
      terminate() {
        running.delete(this);
      }
    },
  };
  const toBlob = vi.fn((done: (blob: Blob | null) => void) => done(PLAIN));
  const canvas = { toBlob } as unknown as HTMLCanvasElement;
  const left = () => urls.size + running.size;
  return { win: win as unknown as Window, canvas, toBlob, sent, bitmap, left };
}

afterEach(() => void vi.useRealTimers());

describe('encoding an export', () => {
  test('a worker gets the picture; the canvas is not asked', async () => {
    const { win, canvas, toBlob, sent, bitmap, left } = page((w) => w.onmessage?.({ data: MADE }));
    expect(await encodeCanvas(win, canvas, 'image/jpeg', 0.92)).toBe(MADE);
    const message = { bitmap, type: 'image/jpeg', quality: 0.92 };
    expect(sent).toEqual([{ message, transfer: [bitmap] }]);
    expect(toBlob).not.toHaveBeenCalled();
    // The worker and its script are gone.
    expect(left()).toBe(0);
  });

  const failures: [string, Answer][] = [
    ['cannot encode', (w) => w.onmessage?.({ data: null })],
    ['does not start', (w) => w.onerror?.({ preventDefault() {} })],
    ['sends what cannot be read', (w) => w.onmessageerror?.()],
  ];
  test.each(failures)('the canvas does it when the worker %s', async (_how, answer) => {
    const { win, canvas, toBlob, left } = page(answer);
    expect(await encodeCanvas(win, canvas, 'image/jpeg', 0.92)).toBe(PLAIN);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.92);
    expect(left()).toBe(0);
  });

  test('the canvas does it when the page allows no worker', async () => {
    const { win, canvas, left } = page(() => {});
    const Worker = class {
      constructor() {
        throw new Error('SecurityError');
      }
    };
    Object.assign(win, { Worker });
    expect(await encodeCanvas(win, canvas, 'image/png')).toBe(PLAIN);
    expect(left()).toBe(0);
    // No copy of the picture was made for it.
    expect(win).toHaveProperty('createImageBitmap.mock.calls.length', 0);
  });

  test('the canvas does it when the worker never answers', async () => {
    vi.useFakeTimers();
    const { win, canvas, toBlob, sent, left } = page(() => {});
    const file = encodeCanvas(win, canvas, 'image/png');
    await vi.advanceTimersByTimeAsync(29_000);
    expect(toBlob).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await file).toBe(PLAIN);
    expect(left()).toBe(0);
    // The next page does not wait for one again.
    expect(await encodeCanvas(win, canvas, 'image/png')).toBe(PLAIN);
    expect(sent).toHaveLength(1);
    // A later export tries again.
    await vi.advanceTimersByTimeAsync(300_000);
    const later = encodeCanvas(win, canvas, 'image/png');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await later).toBe(PLAIN);
    expect(sent).toHaveLength(2);
  });

  test('the canvas does it when the copy for the worker never comes', async () => {
    vi.useFakeTimers();
    const { win, canvas, sent, bitmap, left } = page(() => {});
    let copied: (bitmap: unknown) => void = () => {};
    const createImageBitmap = () => new Promise((resolve) => (copied = resolve));
    Object.assign(win, { createImageBitmap });
    const file = encodeCanvas(win, canvas, 'image/png');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await file).toBe(PLAIN);
    expect(left()).toBe(0);
    // One that comes after all is let go.
    copied(bitmap);
    await vi.advanceTimersByTimeAsync(0);
    expect(bitmap.close).toHaveBeenCalled();
    expect(sent).toEqual([]);
  });

  test('a picture the worker did not take is let go', async () => {
    const { win, canvas, bitmap, left } = page(() => {});
    const { Worker } = win as unknown as { Worker: new (url: string) => FakeWorker };
    Object.assign(win, {
      Worker: class extends Worker {
        postMessage() {
          throw new Error('DataCloneError');
        }
      },
    });
    expect(await encodeCanvas(win, canvas, 'image/png')).toBe(PLAIN);
    expect(bitmap.close).toHaveBeenCalled();
    expect(left()).toBe(0);
  });

  test.each(['Worker', 'OffscreenCanvas', 'createImageBitmap'])(
    'the canvas does it in a browser without %s',
    async (name) => {
      const { win, canvas, sent } = page((w) => w.onmessage?.({ data: MADE }));
      Object.assign(win, { [name]: undefined });
      expect(await encodeCanvas(win, canvas, 'image/png')).toBe(PLAIN);
      expect(sent).toEqual([]);
    },
  );
});
