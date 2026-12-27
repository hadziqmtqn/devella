// The image processor `<devella-canvas>` passes to core: a Web Worker that hashes, scales and
// re-encodes imported pictures off the main thread. The worker is made from `imageWorkerMain`'s
// own source text, so it needs no separate file for a bundler to find. Started on first use.
//
// Every request ends (#317): an import that never did would hold up each export after it. A worker
// that fails is let go of with everything that waits for it, and the next request starts a new one.

import { ImageImportError, type ImageProcessor, type ProcessedImage } from '@devella/core';
import { imageWorkerMain, type WorkerRequest, type WorkerResponse } from './worker-main';

/** How often a worker that owes an answer is asked for a sign of life, ms. */
const PING_MS = 5_000;
/**
 * How many of those it may leave unanswered in a row: one the browser ended (too little memory)
 * may never say so. Counted instead of timed, because a phone that was asleep stops a healthy
 * worker too, and a healthy one answers however long a picture takes.
 */
const MISSES = 6;
/** The id of those questions; requests start at 1. */
const PING = 0;

/** An image processor backed by one Web Worker, started the first time it is asked for work. */
export function imageWorker(): ImageProcessor {
  let worker: Worker | null = null;
  let url: string | undefined;
  let next = PING;
  let misses = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waiting = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();

  const rest = () => {
    clearTimeout(timer);
    timer = undefined;
    misses = 0;
  };

  /** Ends the worker and fails what waits for it. The files themselves may be fine. */
  const giveUp = (why: string) => {
    rest();
    worker?.terminate();
    worker = null;
    const failed = [...waiting.values()];
    waiting.clear();
    const error = new ImageImportError('no-processor', new Error(why));
    for (const pending of failed) pending.reject(error);
  };

  const watch = () => {
    timer = setTimeout(() => {
      if (misses === MISSES) {
        giveUp('the image worker stopped answering');
        return;
      }
      misses += 1;
      worker?.postMessage({ id: PING, op: 'ping' } satisfies WorkerRequest);
      watch();
    }, PING_MS);
  };

  const start = (): Worker => {
    if (worker) return worker;
    // The URL is kept: some engines fetch the script after the constructor returns.
    url ??= URL.createObjectURL(
      new Blob([`(${imageWorkerMain.toString()})();`], { type: 'text/javascript' }),
    );
    const made = new Worker(url);
    // What a worker given up on still had to say no longer counts.
    made.onmessage = (event: MessageEvent<WorkerResponse>) => {
      if (worker !== made) return;
      misses = 0;
      const answer = event.data;
      const pending = waiting.get(answer.id);
      if (!pending) return;
      waiting.delete(answer.id);
      if (waiting.size === 0) rest();
      if (answer.ok) {
        pending.resolve(answer.result);
        return;
      }
      const error = new Error(answer.error);
      pending.reject(answer.unable ? new ImageImportError('no-processor', error) : error);
    };
    // It could not start (a Content Security Policy without `worker-src blob:`), or broke later.
    made.onerror = (event) => {
      event.preventDefault();
      if (worker === made) giveUp('the image worker failed');
    };
    made.onmessageerror = () => {
      if (worker === made) giveUp('an answer of the image worker could not be read');
    };
    worker = made;
    return made;
  };

  const ask = <T>(request: (id: number) => WorkerRequest): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const id = ++next;
      try {
        start().postMessage(request(id));
      } catch (error) {
        reject(new ImageImportError('no-processor', error));
        return;
      }
      waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
      if (timer === undefined) watch();
    });

  return {
    hash: (file) => ask<string>((id) => ({ id, op: 'hash', file })),
    process: (file, maxSide) => ask<ProcessedImage>((id) => ({ id, op: 'process', file, maxSide })),
  };
}
