// A minimal ZIP reader for `.devella` files: it reads what `writeZip` writes (stored entries) and,
// where the platform has `DecompressionStream` (browsers, Node 18+), deflated entries too, so a
// file someone unzipped and zipped again with another tool still opens. Every entry's CRC is
// checked. Sizes are bounded, so a crafted file can't make it allocate without limit. Runs
// without a DOM.

import { crc32 } from '../export/zip';

export interface ZipFile {
  name: string;
  data: Uint8Array;
}

/** Why a ZIP could not be read. */
export class ZipError extends Error {
  override readonly name = 'ZipError';
}

/** Largest entry read, bytes (unpacked). */
export const MAX_ENTRY_BYTES: number = 256 * 1024 * 1024;
/** Largest total read, bytes (unpacked). */
export const MAX_TOTAL_BYTES: number = 1024 * 1024 * 1024;
const MAX_ENTRIES = 20_000;

const decoder = new TextDecoder();

// The end-of-central-directory record: in the last 22 bytes, or before a comment of up to 64 KiB.
function findEnd(view: DataView): number {
  const last = view.byteLength - 22;
  for (let i = last; i >= Math.max(0, last - 0xffff); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) return i;
  }
  throw new ZipError('Not a ZIP file');
}

async function inflate(data: Uint8Array, size: number): Promise<Uint8Array> {
  const Stream = (globalThis as { DecompressionStream?: typeof DecompressionStream })
    .DecompressionStream;
  if (!Stream) throw new ZipError('Compressed entries are not supported here');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new Stream('deflate-raw'));
  const out = new Uint8Array(size);
  let at = 0;
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) {
      await reader.cancel();
      throw new ZipError('Entry is larger than it says');
    }
    out.set(value, at);
    at += value.length;
  }
  if (at !== size) throw new ZipError('Entry is shorter than it says');
  return out;
}

/** The files in ZIP `bytes`, in the order of its directory. Folders are left out. */
export async function readZip(bytes: Uint8Array): Promise<ZipFile[]> {
  if (bytes.byteLength < 22) throw new ZipError('Not a ZIP file');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = findEnd(view);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  if (count > MAX_ENTRIES) throw new ZipError('Too many entries');
  const files: ZipFile[] = [];
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > bytes.byteLength || view.getUint32(at, true) !== 0x02014b50) {
      throw new ZipError('Damaged directory');
    }
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extra + comment;
    if (name.endsWith('/')) continue;
    if (flags & 1) throw new ZipError('Encrypted entries are not supported');
    total += size;
    if (size > MAX_ENTRY_BYTES || total > MAX_TOTAL_BYTES) throw new ZipError('File is too large');
    if (local + 30 > bytes.byteLength || view.getUint32(local, true) !== 0x04034b50) {
      throw new ZipError('Damaged entry');
    }
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + packed > bytes.byteLength) throw new ZipError('Damaged entry');
    const raw = bytes.subarray(start, start + packed);
    let data: Uint8Array;
    if (method === 0) {
      if (packed !== size) throw new ZipError('Damaged entry');
      data = raw.slice();
    } else if (method === 8) {
      data = await inflate(raw, size);
    } else {
      throw new ZipError('Unsupported compression');
    }
    if (crc32(data) !== crc) throw new ZipError(`Damaged entry: ${name}`);
    files.push({ name, data });
  }
  return files;
}
