// What image import accepts and the processing it asks of the host. Hashing, resizing and
// re-encoding run in a Web Worker (CLAUDE.md, rule 2); the host passes that worker as an
// `ImageProcessor` (`@devella/web` makes one). Core only says what it needs. Runs without a DOM.

/** Longest side of an imported picture, px: larger ones are scaled down. */
export const MAX_IMAGE_SIDE = 2560;
/** Files one import takes: the rest of a larger drop or pick are left out. */
export const MAX_IMAGE_FILES = 12;

/** The formats an import accepts, as the file picker's `accept` attribute. */
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg';

/** A picture after processing: what the asset store keeps. */
export interface ProcessedImage {
  blob: Blob;
  /** `image/webp`, or PNG or JPEG where the browser cannot encode WebP (Safari). */
  mime: string;
  width: number;
  height: number;
}

/**
 * The work an import hands to a Web Worker. Every request must end: imports are applied in order,
 * and an export waits for them. One that could not be done here rejects with an `ImageImportError`
 * `no-processor`; any other error counts as a file that cannot be read.
 */
export interface ImageProcessor {
  /**
   * SHA-256 of `file`'s bytes, as 64 lower-case hex digits: the picture's asset id. With anything
   * else the picture is refused, as `no-processor`.
   */
  hash(file: Blob): Promise<string>;
  /**
   * Decodes a PNG, JPEG, WebP or GIF (its first frame), scales it so its longest side is at most
   * `maxSide`, and encodes it again as WebP, which leaves EXIF (and a photo's GPS position)
   * behind. Rejects when the file cannot be decoded.
   */
  process(file: Blob, maxSide: number): Promise<ProcessedImage>;
}

export type ImageFormat = 'raster' | 'svg';

const RASTER = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const RASTER_NAME = /\.(png|jpe?g|webp|gif)$/i;

/** How `file` is imported: as a picture, as an SVG, or not at all (null). */
export function imageFormat(file: Blob & { name?: string }): ImageFormat | null {
  const type = file.type.toLowerCase();
  const name = file.name ?? '';
  if (type === 'image/svg+xml' || (!type && /\.svg$/i.test(name))) return 'svg';
  if (RASTER.has(type) || (!type && RASTER_NAME.test(name))) return 'raster';
  return null;
}

/** The files one import takes: those of an accepted format, at most `MAX_IMAGE_FILES`. */
export function acceptedImages<T extends Blob>(files: Iterable<T>): T[] {
  return [...files].filter((file) => imageFormat(file) !== null).slice(0, MAX_IMAGE_FILES);
}
