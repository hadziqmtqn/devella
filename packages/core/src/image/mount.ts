// Pictures in a mounted editor: the files the canvas draws (cache.ts), the commands (api.ts), drops
// on the canvas, pasted files, the picker, data URLs for exports, and the cleanup of files nothing
// uses (cleanup.ts), run when the editor starts and each time a burst of changes settles. editor.ts
// makes this once and wires it in.

import type { ClipboardEventHandlers } from '../clipboard/events';
import { visibleWorld } from '../input/viewport';
import type { Document } from '../model';
import { centerOf, type Point } from '../model/geometry';
import type { DocumentStore, Frozen } from '../store';
import { type Adoption, startAdoption } from './adoption';
import { Images } from './api';
import type { AssetStore, GuardedAssets } from './assets';
import { AssetCache, keptElsewhere } from './cache';
import { AssetCleanup } from './cleanup';
import { bindImageDrop, withImagePaste } from './drop';
import { type ExportPictures, exportSources, filesOf } from './export';
import { pickImageFiles } from './picker';
import type { ImageProcessor } from './processor';
import type { ImageSources } from './sources';
import type { SvgSanitizer } from './svg';
import { takeTurns } from './turns';

/**
 * How long an export holds cleanups off without getting any file, in ms. A store that never answers
 * would do so for good, and no file would be deleted any more.
 */
const EXPORT_WAIT = 60_000;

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
   * The pictures of the document shown now, for an export that starts: they stay to be had once
   * another document is loaded. Not all of them for a `preview`, which also leaves a store alone
   * that just failed to give one.
   */
  exportPictures(preview: boolean): ExportPictures;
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
  /** Starts keeping the pictures of document `owner`, which is about to be opened. */
  adoption(owner: string): Adoption;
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
    exportPictures(preview) {
      const held = cache.hold();
      // The host may load a newer version of the document, without a picture that this one shows:
      // its file is not deleted before the export has it.
      const lease = preview ? null : cleanup.lease(false);
      return {
        async find(document, wanted) {
          lease?.endIn(EXPORT_WAIT);
          const files = await filesOf(wanted, (id) =>
            held(document, id, preview).finally(() => lease?.endIn(EXPORT_WAIT)),
          );
          return (ids) =>
            exportSources(
              ids,
              async (id) => files.get(id) ?? null,
              (id) => keptElsewhere(document, id),
            );
        },
        end: () => lease?.end(),
      };
    },
    archive: {
      file: (id) => cache.file(id),
      adoption: (owner) =>
        startAdoption({ assets, cache, cleanup, turn, sanitizeSvg: options.svgSanitizer }, owner),
    },
    paste: (handlers) => withImagePaste(handlers, () => images.ready, insert),
    destroy() {
      unbindDrop();
      unwatch();
      images.problems.clear();
      cleanup.destroy();
      cache.destroy();
    },
  };
}
