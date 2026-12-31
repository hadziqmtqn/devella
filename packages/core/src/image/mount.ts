// Pictures in a mounted editor: the files the canvas draws (cache.ts), the commands (api.ts), drops
// on the canvas, pasted files, the picker, data URLs for exports, and the cleanup of files nothing
// uses (cleanup.ts), run when the editor starts and each time a burst of changes settles. editor.ts
// makes this once and wires it in.

import type { ClipboardEventHandlers } from '../clipboard/events';
import { visibleWorld } from '../input/viewport';
import type { Asset, Document } from '../model';
import { centerOf, type Point } from '../model/geometry';
import type { DocumentStore, Frozen } from '../store';
import { Images } from './api';
import { type AssetStore, type GuardedAssets, isAssetId } from './assets';
import { AssetCache } from './cache';
import { AssetCleanup, type ImportLease } from './cleanup';
import { bindImageDrop, withImagePaste } from './drop';
import { exportSources } from './export';
import { pickImageFiles } from './picker';
import type { ImageProcessor } from './processor';
import type { ImageSources } from './sources';
import type { SvgSanitizer } from './svg';
import { takeTurns } from './turns';
import { upload } from './upload';

/** The `createEditor` options for pictures. */
export interface ImageOptions {
  /**
   * Where picture files are kept. Default: in memory, gone when the page closes. `@devella/web`
   * passes IndexedDB. A function that gives the store is asked at each call, for a host that may
   * use another one while the editor is open.
   */
  assets?: AssetStore | (() => AssetStore);
  /**
   * The Web Worker that hashes, scales and re-encodes imported pictures. Without it, pictures
   * cannot be imported (`canInsertImages()` is false). `@devella/web` passes one.
   */
  imageProcessor?: ImageProcessor;
  /** Cleans SVG files before they are kept. Without it, SVG imports are refused. */
  svgSanitizer?: SvgSanitizer;
}

export interface ImagePartsHost {
  readonly store: DocumentStore;
  readonly assets: GuardedAssets;
  readonly container: HTMLElement;
  readonly svg: SVGSVGElement;
  readonly options: Omit<ImageOptions, 'assets'>;
  /** A file finished loading: the canvas draws the pictures again. */
  changed(): void;
  /** Calls `listener` each time a burst of document changes has settled. */
  settled(listener: () => void): () => void;
  /** The canvas size in CSS px, once laid out: pictures go in the middle of the screen. */
  size(): { width: number; height: number } | null;
  selection(): readonly string[];
  select(ids: readonly string[]): void;
  commit(): void;
}

export interface ImageParts {
  readonly images: Images;
  /** What the canvas draws pictures from. */
  readonly sources: ImageSources;
  /** `document` is about to be loaded: pictures of the one shown now are let go of. */
  loading(document: Frozen<Document>): void;
  /**
   * Data URLs of pictures' files, for an export; for its `preview`, a store that just failed to give
   * one is left alone.
   */
  exportSources(assetIds: ReadonlySet<string>, preview?: boolean): Promise<ImageSources>;
  /** Picture files for `.devella` files (archive/). */
  readonly archive: ArchiveFiles;
  /** The editor's clipboard handlers, with pasted picture files imported. */
  paste(handlers: ClipboardEventHandlers): ClipboardEventHandlers;
  destroy(): void;
}

/** What `.devella` export and import need of the picture files. */
export interface ArchiveFiles {
  /** Asset `id`'s file, or null when this browser does not have it. */
  file(id: string): Promise<Blob | null>;
  /**
   * Keeps `file` for `asset` of document `owner`; resolves to where it is kept, or null when it is
   * refused: an SVG without a sanitizer or that the sanitizer refuses, a type pictures are not kept
   * as, or an id no import gives. Rejects when the store cannot keep it, and when it is not
   * `wanted` any more by the time it would go there.
   */
  adopt(
    asset: Asset,
    file: Blob,
    owner: string,
    wanted: () => boolean,
  ): Promise<Pick<Asset, 'store' | 'ref'> | null>;
  /** Holds the cleanup off until `end`, so files just kept are not let go of before they are used. */
  lease(): ImportLease;
}

export function mountImages(host: ImagePartsHost): ImageParts {
  const { store, assets, container, svg, options } = host;
  const cache = new AssetCache({
    store: assets,
    document: () => store.document,
    urls: container.ownerDocument.defaultView?.URL ?? URL,
    changed: host.changed,
  });
  const cleanup = new AssetCleanup({
    store,
    assets,
    forget: (used) => cache.forgetExcept(used),
  });
  const turn = takeTurns();
  const images = new Images({
    store,
    assets,
    turn,
    cache,
    cleanup,
    processor: options.imageProcessor,
    sanitizeSvg: options.svgSanitizer,
    selection: host.selection,
    select: host.select,
    center: () => {
      const size = host.size();
      const box = size && visibleWorld(store.document.viewport, size.width, size.height);
      return box ? centerOf(box) : { x: 0, y: 0 };
    },
    commit: host.commit,
    pick: (multiple) => pickImageFiles(container, multiple),
  });
  const insert = (files: File[], at?: Point) => void images.add(files, at);
  const unbindDrop = bindImageDrop({
    svg,
    document: () => store.document,
    ready: () => images.ready,
    insert,
  });
  const unwatch = host.settled(() => void cleanup.run());
  void cleanup.run();
  return {
    images,
    sources: cache,
    loading: (document) => cache.loading(document),
    exportSources: (ids, preview) =>
      exportSources(
        ids,
        (id) => (preview ? cache.preview(id) : cache.file(id)),
        (id) => cache.elsewhere(id),
      ),
    archive: {
      file: (id) => cache.file(id),
      async adopt(asset, file, owner, wanted) {
        if (!isAssetId(asset.id)) return null;
        let kept: Blob = file;
        // An SVG from a file is cleaned like any SVG import, or refused without a sanitizer.
        if (asset.kind === 'svg' || /svg/i.test(asset.mime)) {
          const sanitize = options.svgSanitizer;
          if (!sanitize) return null;
          try {
            kept = new Blob([await sanitize(await file.text())], { type: 'image/svg+xml' });
          } catch {
            return null;
          }
        } else if (!/^image\/(webp|png|jpeg|gif)$/i.test(asset.mime)) {
          return null;
        }
        const meta = { hash: asset.id, mime: kept.type, width: asset.width, height: asset.height };
        const where = await upload(assets, kept, { ...meta, owner }, { turn, wanted });
        // The canvas asks the store for it. Nothing proves that this file belongs to the id, and a
        // store that had one keeps its own: this one must not show in other documents.
        cache.stored(asset.id);
        return where;
      },
      lease: () => cleanup.lease(),
    },
    paste: (handlers) => withImagePaste(handlers, () => images.ready, insert),
    destroy() {
      unbindDrop();
      unwatch();
      images.problems.clear();
      cache.destroy();
    },
  };
}
