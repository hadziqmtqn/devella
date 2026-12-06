// A minimal PNG writer for small pictures made in code (the paper grain tile): grey with alpha,
// 8 bits, stored without compression. Without a DOM or a canvas, so the tile is the same in Node,
// in a worker, on screen and in exports.

import { base64 } from '../export/fonts';
import { crc32 } from '../export/zip';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** Grey and alpha (colour type 4). */
const GREY_ALPHA = 4;
/** The most bytes one stored deflate block holds. */
const BLOCK = 65_535;

function u32(out: number[], value: number): void {
  out.push((value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255);
}

function chunk(out: number[], type: string, data: Uint8Array): void {
  u32(out, data.length);
  const body = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i += 1) body[i] = type.charCodeAt(i);
  body.set(data, 4);
  for (const byte of body) out.push(byte);
  u32(out, crc32(body));
}

function adler32(data: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of data) {
    a = (a + byte) % 65_521;
    b = (b + a) % 65_521;
  }
  return ((b << 16) | a) >>> 0;
}

/** `raw` (not empty) as a zlib stream of stored (uncompressed) deflate blocks. */
function zlibStored(raw: Uint8Array): Uint8Array {
  const out = [0x78, 0x01];
  for (let at = 0; at < raw.length; at += BLOCK) {
    const size = Math.min(BLOCK, raw.length - at);
    const last = at + size >= raw.length ? 1 : 0;
    out.push(last, size & 255, size >> 8, ~size & 255, (~size >> 8) & 255);
    for (let i = 0; i < size; i += 1) out.push(raw[at + i] as number);
  }
  u32(out, adler32(raw));
  return Uint8Array.from(out);
}

/**
 * A `width` × `height` PNG from `pixels`: two bytes per pixel, grey then alpha, row by row.
 * Throws a `RangeError` when `pixels` does not match the size.
 */
export function greyAlphaPng(width: number, height: number, pixels: Uint8Array): Uint8Array {
  if (!(width > 0 && height > 0) || pixels.length !== width * height * 2) {
    throw new RangeError('pixels do not match the size');
  }
  const header: number[] = [];
  u32(header, width);
  u32(header, height);
  header.push(8, GREY_ALPHA, 0, 0, 0);
  const stride = width * 2;
  const raw = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y += 1) {
    // Each row starts with its filter type: 0, none.
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const out = [...SIGNATURE];
  chunk(out, 'IHDR', Uint8Array.from(header));
  chunk(out, 'IDAT', zlibStored(raw));
  chunk(out, 'IEND', new Uint8Array(0));
  return Uint8Array.from(out);
}

/** `png` as a data URL. */
export const pngDataUrl = (png: Uint8Array): string => `data:image/png;base64,${base64(png)}`;
