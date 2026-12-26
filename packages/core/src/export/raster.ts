// SVG to PNG or JPEG. Browser only: the SVG is drawn through an `<img>` onto a canvas, so it needs
// a window (the editor's). Everything before this step (scope, SVG, fonts, PDF, ZIP) runs without
// a DOM.

import { encodeCanvas } from './encode';

export type RasterType = 'image/png' | 'image/jpeg';

/** JPEG quality, as the prototype's. */
export const JPEG_QUALITY = 0.92;
/** The longest side a picture gets, px, and the most pixels (Safari's canvas limit). */
export const MAX_SIDE = 8192;
export const MAX_PIXELS = 16_777_216;

/**
 * The scale a `width` × `height` frame is drawn at: `scale`, made smaller when the picture would
 * pass the canvas limits.
 */
export function fitScale(width: number, height: number, scale: number): number {
  const w = Math.max(width, 1);
  const h = Math.max(height, 1);
  return Math.min(scale, MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_PIXELS / (w * h)));
}

export interface RasterOptions {
  type: RasterType;
  /** Picture size, px. */
  width: number;
  height: number;
  /** Painted under the SVG first. JPEG has no transparency, so it gets white without one. */
  fill?: string;
}

export interface Raster {
  blob: Blob;
  width: number;
  height: number;
}

/** Draws `svg` (a standalone SVG document) into a picture of `options.width` × `height`. */
export async function rasterize(win: Window, svg: string, options: RasterOptions): Promise<Raster> {
  const width = Math.max(1, Math.round(options.width));
  const height = Math.max(1, Math.round(options.height));
  const image = await loadImage(win, svg);
  const canvas = win.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('export: no 2D canvas');
  const fill = options.fill ?? (options.type === 'image/jpeg' ? '#ffffff' : undefined);
  const paint = () => {
    ctx.clearRect(0, 0, width, height);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(image, 0, 0, width, height);
  };
  paint();
  // Should an engine draw the picture before the fonts embedded in it are ready, the next frame
  // has them: paint once more then.
  await nextFrame(win);
  paint();
  const quality = options.type === 'image/jpeg' ? JPEG_QUALITY : undefined;
  const blob = await encodeCanvas(win, canvas, options.type, quality);
  if (!blob) throw new Error('export: the picture is too large');
  return { blob, width, height };
}

function loadImage(view: Window, svg: string): Promise<HTMLImageElement> {
  const win = view as Window & typeof globalThis;
  const url = win.URL.createObjectURL(new win.Blob([svg], { type: 'image/svg+xml' }));
  const image = new win.Image();
  return new Promise<HTMLImageElement>((resolve, reject) => {
    image.onload = () => {
      const done = () => resolve(image);
      // `decode` waits until the picture can be drawn; not every engine needs it after `load`.
      image.decode ? image.decode().then(done, done) : done();
    };
    image.onerror = () => reject(new Error('export: the SVG could not be drawn'));
    image.src = url;
  }).finally(() => {
    // Revoked once drawn: a picture keeps its pixels after its URL goes.
    setTimeout(() => win.URL.revokeObjectURL(url), 0);
  });
}

function nextFrame(win: Window): Promise<void> {
  return new Promise((resolve) => {
    if (win.requestAnimationFrame) win.requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 16);
  });
}
