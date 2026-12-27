// The image worker's wrapper (#317): every request ends, also when the worker cannot start, breaks
// or falls silent, and the next one gets a new worker. The fake workers here run the real worker's
// source, in a scope of their own; what the browser gives them are this file's globals.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { imageWorker } from '../src/images/worker';
import type { WorkerRequest, WorkerResponse } from '../src/images/worker-main';

/** What a worker made next does. `held`: it gets no `hash` request, but answers a ping. */
type Kind = 'works' | 'blocked' | 'throws' | 'silent' | 'held';

let kind: Kind;
let made: FakeWorker[];
let urls: Blob[];

class FakeWorker {
  onmessage: ((event: { data: WorkerResponse }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  onerror: ((event: { preventDefault(): void }) => void) | null = null;
  readonly kind = kind;
  readonly held: WorkerRequest[] = [];
  readonly sent: WorkerRequest[] = [];
  ended = false;
  readonly #loaded: Promise<void> | undefined;
  readonly #scope: { onmessage?(event: { data: WorkerRequest }): void } & Record<string, unknown>;

  constructor() {
    if (kind === 'throws') throw new Error('SecurityError');
    made.push(this);
    this.#scope = {
      postMessage: (data: WorkerResponse) => {
        if (!this.ended) this.onmessage?.({ data });
      },
    };
    if (kind === 'blocked') queueMicrotask(() => this.fail());
    else this.#loaded = urls[0]?.text().then((js) => new Function('globalThis', js)(this.#scope));
  }

  fail() {
    this.onerror?.({ preventDefault() {} });
  }

  postMessage(data: WorkerRequest) {
    this.sent.push(data);
    if (this.ended || this.kind === 'blocked' || this.kind === 'silent') return;
    if (this.kind === 'held' && data.op !== 'ping') this.held.push(data);
    else this.run(data);
  }

  /** Hands `data` to the worker's code, once that has loaded. */
  run(data: WorkerRequest) {
    void this.#loaded?.then(() => this.#scope.onmessage?.({ data }));
  }

  terminate() {
    this.ended = true;
  }
}

const file = () => new Blob(['abc'], { type: 'image/png' });
const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const noProcessor = { name: 'ImageImportError', problem: 'no-processor' };

/** The parts of a browser that `process` needs and Node lacks; the picture is 20 × 10. */
const browser = (context: object | null = { drawImage() {} }) => {
  vi.stubGlobal('createImageBitmap', async () => ({ width: 20, height: 10, close() {} }));
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => context;
      convertToBlob = async ({ type }: { type: string }) => new Blob(['small'], { type });
    },
  );
};

beforeEach(() => {
  kind = 'works';
  made = [];
  urls = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    urls.push(blob as Blob);
    return `blob:${urls.length}`;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the image worker', () => {
  test('one worker, started on first use, answers every request', async () => {
    const images = imageWorker();
    expect(made).toHaveLength(0);
    expect(await Promise.all([images.hash(file()), images.hash(file())])).toEqual([ABC, ABC]);
    expect(await images.hash(file())).toBe(ABC);
    expect(made).toHaveLength(1);
  });

  test('a file it cannot read is the file’s own failure; the worker stays', async () => {
    browser();
    const images = imageWorker();
    expect(await images.process(file(), 10)).toMatchObject({ width: 10, height: 5 });
    // The browser's own error, and a throw that is no error at all: both are answered.
    for (const thrown of [new Error('The source image could not be decoded.'), undefined]) {
      vi.stubGlobal('createImageBitmap', () => Promise.reject(thrown));
      const error = await images.process(file(), 100).catch((e) => e);
      expect(error).toEqual(new Error(thrown?.message ?? 'undefined'));
      expect(error).not.toHaveProperty('problem');
    }
    expect(await images.hash(file())).toBe(ABC);
    expect(made).toHaveLength(1);
  });

  test.each([
    ['crypto.subtle, on a page without HTTPS', 'hash', () => vi.stubGlobal('crypto', {})],
    [
      'createImageBitmap',
      'process',
      () => {
        browser();
        vi.stubGlobal('createImageBitmap', undefined);
      },
    ],
    [
      'OffscreenCanvas',
      'process',
      () => {
        browser();
        vi.stubGlobal('OffscreenCanvas', undefined);
      },
    ],
    ['a 2D context', 'process', () => browser(null)],
  ] as const)('a browser without %s: the file is not blamed', async (_what, op, lacking) => {
    lacking();
    const images = imageWorker();
    const ask = () => (op === 'hash' ? images.hash(file()) : images.process(file(), 100));
    await expect(ask()).rejects.toMatchObject(noProcessor);
    await expect(ask()).rejects.toMatchObject(noProcessor);
    // The worker itself is fine.
    expect(made.map((w) => w.ended)).toEqual([false]);
  });

  test('one that cannot start fails every request, however often it is tried', async () => {
    kind = 'blocked';
    const images = imageWorker();
    const both = await Promise.allSettled([images.hash(file()), images.process(file(), 100)]);
    expect(both).toEqual([
      { status: 'rejected', reason: expect.objectContaining(noProcessor) },
      { status: 'rejected', reason: expect.objectContaining(noProcessor) },
    ]);
    await expect(images.hash(file())).rejects.toMatchObject(noProcessor);
    await expect(images.hash(file())).rejects.toMatchObject(noProcessor);
    expect(made.map((w) => w.ended)).toEqual([true, true, true]);
    // The script is one and the same.
    expect(urls).toHaveLength(1);
    kind = 'works';
    expect(await images.hash(file())).toBe(ABC);
  });

  test('a browser that throws instead fails the request too', async () => {
    kind = 'throws';
    const images = imageWorker();
    await expect(images.hash(file())).rejects.toMatchObject(noProcessor);
    await expect(images.hash(file())).rejects.toMatchObject(noProcessor);
  });

  test.each(['fail', 'onmessageerror'] as const)(
    'one that breaks later (%s) is replaced, and no longer listened to',
    async (how) => {
      kind = 'held';
      const images = imageWorker();
      const lost = images.hash(file());
      const old = made[0] as FakeWorker;
      old[how]?.();
      await expect(lost).rejects.toMatchObject(noProcessor);
      expect(old.ended).toBe(true);
      const next = images.hash(file());
      old.fail();
      old.onmessage?.({ data: { id: 2, ok: true, result: 'stale' } });
      const now = made[1] as FakeWorker;
      now.run(now.held[0] as WorkerRequest);
      expect(await next).toBe(ABC);
      expect(made).toHaveLength(2);
    },
  );

  test('one that falls silent is given up after half a minute, and the next request works', async () => {
    vi.useFakeTimers();
    kind = 'silent';
    const images = imageWorker();
    let ended = false;
    const lost = images.hash(file()).catch((error) => {
      ended = true;
      return error;
    });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(ended).toBe(false);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await lost).toMatchObject(noProcessor);
    expect(made[0]?.ended).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
    kind = 'works';
    expect(await images.hash(file())).toBe(ABC);
  });

  test('a busy one is waited for however long it takes, and is left alone after', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    kind = 'held';
    const images = imageWorker();
    const slow = images.hash(file());
    const worker = made[0] as FakeWorker;
    for (let i = 0; i < 60; i += 1) await vi.advanceTimersByTimeAsync(5_000);
    expect(worker.sent.filter((r) => r.op === 'ping')).toHaveLength(60);
    expect(worker.ended).toBe(false);
    worker.run(worker.held[0] as WorkerRequest);
    expect(await slow).toBe(ABC);
    expect(vi.getTimerCount()).toBe(0);
  });
});
