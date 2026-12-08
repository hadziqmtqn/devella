// A stand-in for the host's image worker and some picture files, for image tests in Node.

import type { ImageProcessor } from '../src';

/** A "picture" file: its bytes say its size, so the fake processor can read it. */
export function picture(width: number, height: number, name = 'pic.png', tag = ''): File {
  return new File([JSON.stringify({ width, height, tag })], name, { type: 'image/png' });
}

export const SVG_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"><path d="M0 0h24v12H0z" fill="#111"/></svg>';

export function svgFile(text: string = SVG_ICON, name = 'icon.svg'): File {
  return new File([text], name, { type: 'image/svg+xml' });
}

const hex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

/** Hashes with Web Crypto and "re-encodes" by scaling the size the file says. */
export function fakeProcessor(): ImageProcessor & { processed: number } {
  const processor = {
    processed: 0,
    async hash(file: Blob) {
      return hex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    },
    async process(file: Blob, maxSide: number) {
      processor.processed += 1;
      const { width, height } = JSON.parse(await file.text());
      if (!width) throw new Error('not a picture');
      const k = Math.min(1, maxSide / Math.max(width, height));
      const size = { width: Math.round(width * k), height: Math.round(height * k) };
      return { blob: new Blob(['webp'], { type: 'image/webp' }), mime: 'image/webp', ...size };
    },
  };
  return processor;
}

/**
 * The fake processor, slowed down: each `process` call waits until the test calls `release()`,
 * so a test can act while a picture is still processing.
 */
export function slowProcessor(): ImageProcessor & { waiting(): number; release(): void } {
  const inner = fakeProcessor();
  let held: (() => void)[] = [];
  return {
    hash: (file) => inner.hash(file),
    async process(file, maxSide) {
      await new Promise<void>((resolve) => held.push(resolve));
      return inner.process(file, maxSide);
    },
    waiting: () => held.length,
    release() {
      const now = held;
      held = [];
      for (const resolve of now) resolve();
    },
  };
}

/** The asset id an import gives `file`. */
export const assetIdOf = (file: Blob): Promise<string> => fakeProcessor().hash(file);
