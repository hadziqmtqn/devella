// One file through the import pipeline (spec, "Alur impor gambar"): checked, hashed for its asset
// id, processed by the host's worker (a picture) or sanitized (an SVG), and kept by the asset
// store. The result is the asset's metadata for the document; putting it there, and the image
// block, is a command (commands.ts). Runs without a DOM.

import type { Asset } from '../model';
import type { Frozen } from '../store';
import { type AssetMeta, type AssetStore, isAssetId } from './assets';
import { type ImageProcessor, imageFormat, MAX_IMAGE_SIDE } from './processor';
import { isMonochrome, type SvgSanitizer, svgSize } from './svg';
import { type Turn, upload } from './upload';

/**
 * Why a file was not imported. `svg-unusable`: the sanitizer left no SVG to show (not an `<svg>`
 * root, or nothing drawn once the unsafe parts were removed). `no-processor`: nothing here could
 * process it, and the file itself may be fine: the host passed no image processor, or its worker
 * could not start (a Content Security Policy without `worker-src blob:`), stopped, or lacks what it
 * needs in this browser (`crypto.subtle` on a page that is neither HTTPS nor localhost). Also when
 * the processor's `hash` gives something other than an asset id.
 * `not-stored`: the asset store could not keep it (it is full, or out of reach).
 */
export type ImageImportProblem =
  | 'format'
  | 'no-processor'
  | 'no-sanitizer'
  | 'not-stored'
  | 'svg-unusable'
  | 'unreadable';

export class ImageImportError extends Error {
  readonly problem: ImageImportProblem;

  constructor(problem: ImageImportProblem, cause?: unknown) {
    super(`image import: ${problem}`, { cause });
    this.name = 'ImageImportError';
    this.problem = problem;
  }
}

export interface ImageImportDeps {
  readonly processor: ImageProcessor;
  readonly store: AssetStore;
  /** The host's SVG sanitizer; without one, SVG files are refused. */
  readonly sanitizeSvg?: SvgSanitizer;
  /**
   * The asset with id `id` when the document has it and its file is at hand: the same file again
   * is neither processed nor stored again.
   */
  known(id: string): Frozen<Asset> | undefined;
  /** The file kept for asset `id`, and its `ref`: shown from this local copy at once. */
  kept?(id: string, file: Blob, ref: string): void;
  /** Shared by the imports that run together, so that the store gets a few files at a time. */
  readonly turn?: Turn;
  /** The id of the document the file is for: the store records it as the file's owner. */
  readonly owner?: string;
  /** Aborted when the result is no longer wanted: the file is then not stored. */
  readonly signal?: AbortSignal;
}

/** What a step threw, as the reason the import failed: its own when it gave one, else `problem`. */
const failure = (error: unknown, problem: ImageImportProblem = 'unreadable') =>
  error instanceof ImageImportError ? error : new ImageImportError(problem, error);

/** Imports `file` and resolves to its asset; rejects with an `ImageImportError`. */
export async function importImage(
  file: Blob & { name?: string },
  deps: ImageImportDeps,
): Promise<Asset> {
  const format = imageFormat(file);
  if (!format) throw new ImageImportError('format');
  if (format === 'svg' && !deps.sanitizeSvg) throw new ImageImportError('no-sanitizer');
  let hash: string;
  try {
    hash = await deps.processor.hash(file);
  } catch (error) {
    throw failure(error);
  }
  // The picture would show here, but no `.devella` file could bring it back (adoption.ts).
  if (!isAssetId(hash)) {
    const cause = new TypeError("An image processor's `hash` must give 64 lower-case hex digits");
    throw new ImageImportError('no-processor', cause);
  }
  const known = deps.known(hash);
  if (known) return structuredClone(known) as Asset;

  let kept: { blob: Blob; mime: string; width: number; height: number; monochrome?: boolean };
  try {
    if (format === 'raster') {
      kept = await deps.processor.process(file, MAX_IMAGE_SIDE);
    } else {
      // Size, one-colour check and the stored file all come from the sanitized text.
      const clean = await (deps.sanitizeSvg as SvgSanitizer)(await file.text());
      const mime = 'image/svg+xml';
      kept = { blob: new Blob([clean], { type: mime }), mime, ...svgSize(clean) };
      if (isMonochrome(clean)) kept.monochrome = true;
    }
  } catch (error) {
    throw failure(error);
  }
  const { blob, mime, width, height } = kept;
  const meta: AssetMeta = { hash, mime, width, height };
  if (deps.owner !== undefined) meta.owner = deps.owner;
  let where: Pick<Asset, 'store' | 'ref'>;
  try {
    const wanted = () => !deps.signal?.aborted;
    where = await upload(deps.store, blob, meta, { turn: deps.turn, wanted });
  } catch (error) {
    throw failure(error, 'not-stored');
  }
  deps.kept?.(hash, blob, where.ref);
  const asset: Asset = {
    id: hash,
    kind: format,
    mime,
    width,
    height,
    bytes: blob.size,
    name: file.name ?? '',
    ...where,
  };
  if (kept.monochrome) asset.monochrome = true;
  return asset;
}
