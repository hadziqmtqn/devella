// Pictures in the editor: the public commands (the toolbar's Insert menu, the I key, the bubble,
// the panel and the context menu call these), and the import of files from the picker, a drop or
// a paste. The slow part of an import (hashing, the worker, the asset store) runs as a store task,
// so its result lands as one change, in order with every other change (CLAUDE.md, rule 4).
//
// While an import is processing (#37), nothing of it is in the document: its picture appears,
// as one undo step, only once its file is stored, so there is never an empty block to delete,
// move or undo. Undo and redo meanwhile act on the steps already there; the import lands after
// them, on the document as it is then. A replace whose picture was deleted (or undone away)
// meanwhile changes nothing. A file stored for an import that did not land is let go of by the
// next cleanup (cleanup.ts), which waits for imports in progress.

import type { Asset } from '../model';
import type { Point } from '../model/geometry';
import type { DocumentStore, Draft } from '../store';
import type { AssetStore } from './assets';
import type { AssetCache } from './cache';
import type { AssetCleanup } from './cleanup';
import {
  addImages,
  autoTint,
  isReplaceable,
  replaceImageAsset,
  restoreImageShape,
  setImageCaption,
  setImageSize,
  setImageTint,
} from './commands';
import { type ImageImportDeps, type ImageImportProblem, importImage } from './import';
import { type ImageProblem, ImageProblems, leftOut, nameOf } from './problems';
import { acceptedImages, type ImageProcessor, imageFormat } from './processor';
import type { SvgSanitizer } from './svg';
import type { Turn } from './upload';

/** What an import did. */
export interface ImageImportResult {
  /** The new image blocks, selected. */
  ids: string[];
  /** Files that were taken but could not be imported, and why. */
  failed: { name: string; problem: ImageImportProblem }[];
  /** Files left out: not PNG, JPEG, WebP, GIF or SVG, or past the 12 one import takes. */
  skipped: number;
}

/** The editor's picture commands. Each change is one undo step. */
export interface ImageCommands {
  /** Whether pictures can be imported: the host passed an image processor (`imageProcessor`). */
  canInsertImages(): boolean;
  /**
   * Imports up to 12 PNG, JPEG, WebP, GIF or SVG files (SVG only with an `svgSanitizer`) as image
   * blocks centred on world point `at` (default: the middle of the screen), each further one
   * stepping down and right, and selects them; all of them are one undo step. Pictures are scaled
   * down to 2,560 px on their longest side and stored as WebP in the asset store, once per file.
   */
  insertImages(files: Iterable<Blob>, options?: { at?: Point }): Promise<ImageImportResult>;
  /**
   * Opens the system file picker and imports the files picked, as `insertImages`; with `replace`,
   * one file that replaces picture `replace`'s (as `replaceImage`). What could not be imported
   * comes with the `imageproblem` event.
   */
  pickImages(options?: { at?: Point; replace?: string }): void;
  /**
   * Shows `file` in picture `id` instead: it keeps its place, width, caption and turn; its height
   * follows the new picture's proportions. Resolves to false when `id` is not an unlocked picture
   * or the file cannot be imported; why it cannot comes with the `imageproblem` event.
   */
  replaceImage(id: string, file: Blob): Promise<boolean>;
  /**
   * Gives the pictures among `ids` (default: the selection) a caption with `text`, or with null
   * takes their captions away. To type one, use `editText(id)`.
   */
  setImageCaption(text: string | null, ids?: Iterable<string>): boolean;
  /**
   * Tints the one-colour SVG pictures among `ids` with `color` (`auto`: the ink of the surface
   * under them, dark on paper and light on a dark canvas); null shows their own colours.
   */
  setImageTint(color: string | null, ids?: Iterable<string>): boolean;
  /** "Original shape": the pictures among `ids` take their file's proportions again. */
  restoreImageShape(ids?: Iterable<string>): boolean;
  /**
   * Sizes the pictures among `ids` to `size` px on their longest side, keeping their proportions
   * and centre (an icon's quick sizes 32 / 48 / 64). False when none changed.
   */
  setImageSize(size: number, ids?: Iterable<string>): boolean;
  /**
   * Places another picture of asset `assetId`, one this document already has (its `assets`), centred
   * on world point `at` (default: the middle of the screen), and selects it. Returns its id, or
   * null when the document has no such asset.
   */
  insertAsset(assetId: string, options?: { at?: Point }): string | null;
  /**
   * Asset `assetId`'s file from the asset store, for a preview; null when it is not there, or when
   * the store fails, which is then left alone for half a minute.
   */
  getAssetFile(assetId: string): Promise<Blob | null>;
}

export interface ImagesHost {
  readonly store: DocumentStore;
  readonly assets: AssetStore;
  /** Uploads take turns, with those of a `.devella` file too. */
  readonly turn?: Turn;
  readonly cache: AssetCache;
  readonly cleanup: AssetCleanup;
  readonly processor?: ImageProcessor;
  readonly sanitizeSvg?: SvgSanitizer;
  selection(): readonly string[];
  select(ids: readonly string[]): void;
  /** The middle of the screen, in world coordinates. */
  center(): Point;
  /** Ends the edit in progress, if any. */
  commit(): void;
  /** Opens the system file picker; resolves to the files picked. */
  pick(multiple: boolean): Promise<File[]>;
}

/** What the Library says of the icons it imports. */
export interface IconImport {
  source: NonNullable<Asset['source']>;
  autoTint: boolean;
}

export class Images {
  readonly commands: ImageCommands;
  /** What imports left out, for those that have no result to say it in. */
  readonly problems: ImageProblems = new ImageProblems();
  readonly #host: ImagesHost;

  constructor(host: ImagesHost) {
    this.#host = host;
    const change = (recipe: (draft: Draft) => string[] | boolean) => {
      host.commit();
      let changed = false;
      host.store.change(
        (draft) => {
          const result = recipe(draft);
          changed = Array.isArray(result) ? result.length > 0 : result;
        },
        { origin: 'api' },
      );
      return changed;
    };
    const ids = (given?: Iterable<string>) => [...(given ?? host.selection())];
    this.commands = {
      canInsertImages: () => this.ready,
      insertImages: (files, options) => this.insert(files, options?.at, 'api'),
      pickImages: (options = {}) => {
        if (!this.ready) return;
        const { replace } = options;
        void host.pick(replace === undefined).then((files) => {
          if (files.length === 0) return;
          if (replace !== undefined) void this.replace(replace, files[0] as File);
          else void this.add(files, options.at);
        });
      },
      replaceImage: (id, file) => this.replace(id, file),
      setImageCaption: (text, given) => change((d) => setImageCaption(d, ids(given), text)),
      setImageTint: (color, given) => change((d) => setImageTint(d, ids(given), color)),
      restoreImageShape: (given) => change((d) => restoreImageShape(d, ids(given))),
      setImageSize: (size, given) => change((d) => setImageSize(d, ids(given), size)),
      insertAsset: (assetId, options) => {
        const asset = host.store.document.assets[assetId];
        if (!asset) return null;
        const point = options?.at ?? host.center();
        let placed: string[] = [];
        change((d) => {
          placed = addImages(d, [structuredClone(asset) as Asset], point);
          return placed;
        });
        if (placed.length > 0) host.select(placed);
        return placed[0] ?? null;
      },
      getAssetFile: (assetId) =>
        host.store.document.assets[assetId] ? host.cache.preview(assetId) : Promise.resolve(null),
    };
  }

  /** Whether pictures can be imported. */
  get ready(): boolean {
    return this.#host.processor !== undefined;
  }

  /**
   * Imports `files` as `insert`, for the user: from the picker, a drop, a paste or the Library.
   * Nobody waits for what went wrong, so it is reported (`problems`), unless another document was
   * loaded meanwhile: the files were never for that one. Resolves to the new blocks.
   */
  async add(files: Iterable<Blob>, at?: Point, icon?: IconImport): Promise<string[]> {
    const all = [...files];
    const { result, dropped } = await this.#import(all, at, 'user', icon);
    if (!dropped) this.problems.report([...result.failed, ...leftOut(all)]);
    return result.ids;
  }

  /** Imports `files` centred on `at` (default: the middle of the screen). */
  async insert(
    files: Iterable<Blob>,
    at: Point | undefined,
    origin: 'user' | 'api',
  ): Promise<ImageImportResult> {
    return (await this.#import([...files], at, origin)).result;
  }

  /**
   * With `icon`, the files are icons: their assets record where they came from (provenance, kept
   * with the document), and with `icon.autoTint` (drawn in `currentColor`) the pictures take the
   * automatic ink. `dropped` when another document was loaded before they were ready.
   */
  async #import(
    all: readonly Blob[],
    at: Point | undefined,
    origin: 'user' | 'api',
    icon?: IconImport,
  ): Promise<{ result: ImageImportResult; dropped: boolean }> {
    const host = this.#host;
    const taken = acceptedImages(all);
    const result: ImageImportResult = { ids: [], failed: [], skipped: all.length - taken.length };
    if (!this.ready || taken.length === 0) {
      if (!this.ready)
        result.failed = taken.map((f) => ({ name: nameOf(f), problem: 'no-processor' }));
      return { result, dropped: false };
    }
    host.commit();
    const point = at ?? host.center();
    const lease = host.cleanup.lease();
    let dropped = true; // until the store takes the result
    try {
      await host.store.task(
        async (signal) => {
          await lease.ready;
          const deps = this.#deps(signal);
          return Promise.allSettled(taken.map((file) => importImage(file, deps)));
        },
        (draft, settled) => {
          dropped = false;
          const assets = [];
          for (const [i, outcome] of settled.entries()) {
            if (outcome.status === 'fulfilled') {
              if (icon) outcome.value.source = { ...icon.source };
              assets.push(outcome.value);
            } else
              result.failed.push({ name: nameOf(taken[i]), problem: problemOf(outcome.reason) });
          }
          result.ids = addImages(draft, assets, point);
          // Icons drawn in the current colour take the automatic ink, so they read on any surface.
          if (icon?.autoTint) autoTint(draft, result.ids);
        },
        { origin },
      );
    } finally {
      lease.end();
    }
    if (result.ids.length > 0) host.select(result.ids);
    return { result, dropped };
  }

  async replace(id: string, file: Blob): Promise<boolean> {
    const host = this.#host;
    if (!this.ready) {
      if (host.store.document.elements.some((el) => el.id === id && isReplaceable(el))) {
        const problem = imageFormat(file) ? 'no-processor' : 'format';
        this.problems.report([{ name: nameOf(file), problem }]);
      }
      return false;
    }
    host.commit();
    let replaced = false;
    const failed: ImageProblem[] = [];
    const lease = host.cleanup.lease();
    await host.store
      .task(
        async (signal) => {
          await lease.ready;
          return Promise.allSettled([importImage(file, this.#deps(signal))]);
        },
        // Not reached when another document was loaded meanwhile: there is nothing to say then.
        (draft, [outcome]) => {
          if (outcome.status === 'fulfilled') {
            replaced = replaceImageAsset(draft, id, outcome.value);
          } else if (isReplaceable(draft.element(id))) {
            // Once the picture is gone or locked, the file no longer matters.
            failed.push({ name: nameOf(file), problem: problemOf(outcome.reason) });
          }
        },
        { origin: 'user' },
      )
      .catch(() => false)
      .finally(() => lease.end());
    this.problems.report(failed);
    return replaced;
  }

  #deps(signal: AbortSignal): ImageImportDeps {
    const { processor, assets, turn, sanitizeSvg, cache, store } = this.#host;
    const owner = store.document.id;
    return {
      processor: processor as ImageProcessor,
      store: assets,
      turn,
      sanitizeSvg,
      known: (id: string) => (cache.stands(id) ? store.document.assets[id] : undefined),
      kept: (id: string, file: Blob, ref: string) => cache.keep(id, file, { ref, doc: owner }),
      owner,
      signal,
    };
  }
}

const problemOf = (reason: unknown): ImageImportProblem =>
  (reason as { problem?: ImageImportProblem })?.problem ?? 'unreadable';
