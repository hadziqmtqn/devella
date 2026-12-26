// A canvas to a PNG or JPEG file, in a worker where the browser has one for it. Chromium encodes
// `toBlob` on the page's own thread in its idle time, and with too little of that it waits for a
// timeout first: up to 6.7 s, on Android up to 13 s (#311; canvas_async_blob_creator.cc). In a
// worker it encodes at once, and the page stays responsive in every engine.

import type { RasterType } from './raster';

// The worker's whole script: one picture in, its file out, or null when it cannot be made.
const WORKER = `onmessage = async ({ data: { bitmap, type, quality } }) => {
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    bitmap.close();
    postMessage(await canvas.convertToBlob({ type, quality }));
  } catch {
    postMessage(null);
  }
};`;

/** How long it may take with a worker, ms. One the browser ended (too little memory) may never say so. */
const WORKER_MS = 30_000;
/** How long a window then goes without, ms: the other pages of an export do not wait as well. */
const PAUSE_MS = 300_000;
/** Until when, by window. Not for good: a phone that was asleep stops a healthy worker too. */
const without = new WeakMap<Window, number>();

/** `canvas` as a file, or null when the browser cannot make one (the picture is too large). */
export async function encodeCanvas(
  win: Window,
  canvas: HTMLCanvasElement,
  type: RasterType,
  quality?: number,
): Promise<Blob | null> {
  const blob = await encodeInWorker(win as Window & typeof globalThis, canvas, type, quality);
  return blob ?? new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Null when there is no worker for it: an older browser, or a page that does not allow one. */
async function encodeInWorker(
  win: Window & typeof globalThis,
  canvas: HTMLCanvasElement,
  type: RasterType,
  quality?: number,
): Promise<Blob | null> {
  if (!win.Worker || !win.OffscreenCanvas || !win.createImageBitmap) return null;
  if (Date.now() < (without.get(win) ?? 0)) return null;
  const url = win.URL.createObjectURL(new win.Blob([WORKER], { type: 'text/javascript' }));
  let worker: Worker | undefined;
  let late: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  const tooLate = new Promise<null>((resolve) => {
    late = setTimeout(() => {
      without.set(win, Date.now() + PAUSE_MS);
      resolve(null);
    }, WORKER_MS);
  });
  const encode = async (): Promise<Blob | null> => {
    const made = new win.Worker(url);
    worker = made;
    const answer = new Promise<Blob | null>((resolve) => {
      made.onmessage = (event: MessageEvent<Blob | null>) => resolve(event.data);
      made.onmessageerror = () => resolve(null);
      made.onerror = (event) => {
        event.preventDefault();
        resolve(null);
      };
    });
    const bitmap = await win.createImageBitmap(canvas);
    try {
      if (over) return null;
      made.postMessage({ bitmap, type, quality }, [bitmap]);
    } finally {
      // Lets go of a copy that the worker did not take; does nothing to one that it has.
      bitmap.close();
    }
    return answer;
  };
  try {
    return await Promise.race([encode(), tooLate]);
  } catch {
    return null;
  } finally {
    over = true;
    clearTimeout(late);
    worker?.terminate();
    win.URL.revokeObjectURL(url);
  }
}
