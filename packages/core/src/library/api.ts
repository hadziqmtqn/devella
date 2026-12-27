// The Library's commands on the editor (spec, "Ikon, logo, dan Pustaka"): registering icon packs
// (IconifyJSON) and icon sources, searching them, and inserting an icon. An icon goes in through
// the picture import (image/api.ts): its SVG is sanitized by the host's sanitizer (none: refused),
// kept in the asset store with where it came from (pack, icon, version, licence), and placed as an
// image block, one undo step in the command queue. So the document stays whole when the pack is
// gone or the source is offline.

import type { Asset } from '../model';
import type { Point } from '../model/geometry';
import type {
  IconLibrary,
  IconPackInfo,
  IconPackKind,
  IconSearchOptions,
  IconSearchResult,
  IconSource,
  IconSourceInfo,
  IconSourceItem,
} from './registry';

export interface LibraryCommands {
  /**
   * Adds icon pack `pack`, an IconifyJSON object, shown under `kind`'s tab (default `icons`); a
   * pack with the same prefix is replaced. An `@iconify-json/*` package keeps the name, author and
   * license apart from the icons, so pass both files: `{ ...icons, info }`, from its `icons.json`
   * and `info.json`. Without `info` the Library shows no license, and placed icons keep none.
   * Throws an `IconPackError` when it is not a pack this build can read.
   */
  registerIconPack(pack: unknown, options?: { kind?: IconPackKind }): IconPackInfo;
  /** Removes pack `prefix`. Icons already placed stay: their files are in the asset store. */
  unregisterIconPack(prefix: string): boolean;
  /** The packs registered, in the order they came. */
  getIconPacks(): IconPackInfo[];
  /**
   * Icons of the registered packs whose names or aliases match `query` (each word starts a word
   * of the name, or the query run together is part of it; case and accents ignored), best first,
   * in pages of `limit`. An empty query lists them all.
   */
  searchIcons(query: string, options?: IconSearchOptions): IconSearchResult;
  /**
   * Icon `name` of pack `pack` as SVG text, for a preview. It is the pack's own text, not
   * sanitized: show it only as an image (`<img>`), never put it into the page. Null when there is
   * no such icon.
   */
  getIconPreview(pack: string, name: string): string | null;
  /** Whether icons can be inserted: the host passed an image processor and an SVG sanitizer. */
  canInsertIcons(): boolean;
  /**
   * Places icon `name` of pack `pack` centred on world point `at` (default: the middle of the
   * screen) and selects it, as one undo step. Resolves to the new image block's id, or null when
   * there is no such icon or it could not be imported; why it could not comes with the
   * `imageproblem` event.
   */
  insertIcon(pack: string, name: string, options?: { at?: Point }): Promise<string | null>;
  /** Adds an icon source (see `IconSource`). Returns a function that removes it. */
  registerIconSource(source: IconSource): () => void;
  /** The icon sources registered. */
  getIconSources(): IconSourceInfo[];
  /**
   * Asks source `id` for icons matching `query`, for the Icons tab unless `kind` says logos.
   * Rejects when the source fails.
   */
  searchIconSource(
    id: string,
    query: string,
    options?: { signal?: AbortSignal; kind?: IconPackKind },
  ): Promise<IconSourceItem[]>;
  /** Places `item` from source `id`, as `insertIcon`. Rejects when the source fails. */
  insertSourceIcon(
    id: string,
    item: IconSourceItem,
    options?: { at?: Point; signal?: AbortSignal },
  ): Promise<string | null>;
}

export interface LibraryHost {
  readonly library: IconLibrary;
  /** Whether SVG pictures can be imported (processor and sanitizer present). */
  canImportSvg(): boolean;
  /** Imports `svg` as a picture with provenance `source`; resolves to the new block's id. */
  insertSvg(
    svg: string,
    fileName: string,
    source: Asset['source'],
    at?: Point,
  ): Promise<string | null>;
}

const neverAborted = () => new AbortController().signal;

export function createLibraryCommands(host: LibraryHost): LibraryCommands {
  const { library } = host;
  return {
    registerIconPack: (pack, options) => library.register(pack, options?.kind),
    unregisterIconPack: (prefix) => library.unregister(prefix),
    getIconPacks: () => library.packs(),
    searchIcons: (query, options) => library.search(query, options),
    getIconPreview: (pack, name) => library.svg(pack, name),
    canInsertIcons: () => host.canImportSvg(),
    async insertIcon(pack, name, options) {
      const info = library.pack(pack);
      const svg = library.svg(pack, name);
      if (!info || !svg || !host.canImportSvg()) return null;
      const source = {
        pack,
        icon: name,
        version: info.version ?? '',
        license: info.license?.spdx ?? info.license?.title ?? '',
      };
      return host.insertSvg(svg, `${name}.svg`, source, options?.at);
    },
    registerIconSource: (source) => library.addSource(source),
    getIconSources: () => library.sources(),
    async searchIconSource(id, query, options) {
      const source = library.source(id);
      if (!source) return [];
      return source.search(query, {
        signal: options?.signal ?? neverAborted(),
        kind: options?.kind ?? 'icons',
      });
    },
    async insertSourceIcon(id, item, options) {
      const source = library.source(id);
      if (!source || !host.canImportSvg()) return null;
      const svg = await source.load(item, { signal: options?.signal ?? neverAborted() });
      if (typeof svg !== 'string') return null;
      const provenance = {
        pack: item.pack ?? item.set ?? id,
        icon: item.name,
        version: item.version ?? '',
        license: item.license ?? '',
      };
      return host.insertSvg(svg, `${item.name}.svg`, provenance, options?.at);
    },
  };
}
