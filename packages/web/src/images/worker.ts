// The image processor `<devella-canvas>` passes to core: a Web Worker that hashes, scales and
// re-encodes imported pictures off the main thread. The worker is made from `imageWorkerMain`'s
// own source text, so it needs no separate file for a bundler to find. Started on first use.

import type { ImageProcessor, ProcessedImage } from '@devella/core';
import { imageWorkerMain, type WorkerRequest, type WorkerResponse } from './worker-main';

/** An image processor backed by one Web Worker, started the first time it is asked for work. */
export function imageWorker(): ImageProcessor {
  let worker: Worker | null = null;
  let next = 0;
  const waiting = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();

  const start = (): Worker => {
    if (worker) return worker;
    const source = `(${imageWorkerMain.toString()})();`;
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    // The URL is kept: some engines fetch the script after the constructor returns.
    const made = new Worker(url);
    made.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const answer = event.data;
      const pending = waiting.get(answer.id);
      if (!pending) return;
      waiting.delete(answer.id);
      if (answer.ok) pending.resolve(answer.result);
      else pending.reject(new Error(answer.error));
    };
    made.onerror = (event) => {
      event.preventDefault();
      for (const pending of waiting.values()) pending.reject(new Error('image worker failed'));
      waiting.clear();
    };
    worker = made;
    return made;
  };

  const ask = <T>(request: Omit<WorkerRequest, 'id'>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const id = ++next;
      waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
      try {
        start().postMessage({ ...request, id });
      } catch (error) {
        waiting.delete(id);
        reject(error as Error);
      }
    });

  return {
    hash: (file) => ask<string>({ op: 'hash', file }),
    process: (file, maxSide) => ask<ProcessedImage>({ op: 'process', file, maxSide }),
  };
}
