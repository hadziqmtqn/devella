// The icon packs and icon sources the host registered (spec: core ships no icons, only the
// Library: packs and extensions bring them). Packs are searched here, synchronously and in pages;
// sources search elsewhere (an online service), so they are asked one at a time. Runs without a
// DOM.

import { type IconifyJSON, iconSvg, readIconPack, resolveIcon } from './iconify';
import { type IndexedIcon, indexPack, matchScore, normalize } from './search';

/** Which Library tab a pack shows under. */
export type IconPackKind = 'icons' | 'logos';

/** A registered pack, as the Library shows it. */
export interface IconPackInfo {
  /** The pack's id (its IconifyJSON prefix). */
  prefix: string;
  name: string;
  kind: IconPackKind;
  /** How many icons it lists. */
  total: number;
  version?: string;
  author?: { name: string; url?: string };
  license?: { title: string; spdx?: string; url?: string };
  /** Made by the user from their own SVG files (`makeIconPack`): can be renamed and removed. */
  own?: boolean;
}

/** One icon found by `searchIcons`. */
export interface IconResult {
  pack: string;
  name: string;
}

export interface IconSearchOptions {
  /** Only packs shown under this tab. */
  kind?: IconPackKind;
  /** Only this pack. */
  pack?: string;
  /** Results to skip, for the next page. Default 0. */
  offset?: number;
  /** Results to give at most. Default 120. */
  limit?: number;
}

export interface IconSearchResult {
  icons: IconResult[];
  /** How many icons match in all, for paging. */
  total: number;
}

/** One icon an icon source found. */
export interface IconSourceItem {
  /** The source's own id for the icon, passed back to `load`. */
  id: string;
  name: string;
  /** The set's id (for example "lucide"), kept as the icon's pack in `asset.source`. */
  pack?: string;
  /** The set it belongs to, for example "Lucide". */
  set?: string;
  version?: string;
  /** Its licence, for example "MIT". */
  license?: string;
  /** A preview: SVG text or an image URL. Shown as an image only. */
  preview?: string;
  /** Its licence asks that the author be credited (CC BY): the Library says so. */
  attribution?: boolean;
}

/** What a source's search is asked for. */
export interface IconSourceSearch {
  signal: AbortSignal;
  /** The Library tab searching: plain icons or logos. */
  kind: IconPackKind;
}

/** A source as the Library lists it. */
export interface IconSourceInfo {
  id: string;
  label: string;
  /** Set for a source that searches over the network: the host it asks. */
  online?: string;
}

/**
 * Icons from elsewhere (for example `@devella/icons-iconify`, which searches the Iconify API).
 * Searched only when the user types in the Library; what `load` gives is sanitized and copied
 * into the asset store, so documents keep working without the source.
 */
export interface IconSource {
  id: string;
  label: string;
  /**
   * The host a source that searches over the network asks, for example "api.iconify.design".
   * The built-in Library then asks the user to turn the source on before it is ever searched.
   */
  online?: string;
  search(query: string, options: IconSourceSearch): Promise<IconSourceItem[]>;
  /** The icon's SVG text. */
  load(item: IconSourceItem, options: { signal: AbortSignal }): Promise<string>;
}

const DEFAULT_LIMIT = 120;

interface Entry {
  pack: IconifyJSON;
  info: IconPackInfo;
  index: IndexedIcon[];
}

export class IconLibrary {
  readonly #packs = new Map<string, Entry>();
  readonly #sources = new Map<string, IconSource>();
  readonly #listeners = new Set<() => void>();

  /** Checks and adds `value` (IconifyJSON), replacing a pack with the same prefix. */
  register(value: unknown, kind: IconPackKind = 'icons', own = false): IconPackInfo {
    const pack = readIconPack(value);
    const index = indexPack(pack);
    const info: IconPackInfo = {
      prefix: pack.prefix,
      name: pack.info?.name ?? pack.prefix,
      kind,
      total: index.length,
    };
    if (pack.info?.version) info.version = pack.info.version;
    if (pack.info?.author) info.author = { ...pack.info.author };
    if (pack.info?.license) info.license = { ...pack.info.license };
    if (own) info.own = true;
    this.#packs.set(pack.prefix, { pack, info, index });
    this.#changed();
    return { ...info };
  }

  /** Pack `prefix` as registered (a copy), or null. */
  data(prefix: string): IconifyJSON | null {
    const entry = this.#packs.get(prefix);
    return entry ? structuredClone(entry.pack) : null;
  }

  /** Gives pack `prefix` the name `name`; false when there is no such pack. */
  rename(prefix: string, name: string): boolean {
    const entry = this.#packs.get(prefix);
    if (!entry) return false;
    entry.info.name = name;
    entry.pack.info = { ...entry.pack.info, name };
    this.#changed();
    return true;
  }

  unregister(prefix: string): boolean {
    const gone = this.#packs.delete(prefix);
    if (gone) this.#changed();
    return gone;
  }

  packs(): IconPackInfo[] {
    return [...this.#packs.values()].map((e) => structuredClone(e.info));
  }

  pack(prefix: string): IconPackInfo | null {
    const entry = this.#packs.get(prefix);
    return entry ? structuredClone(entry.info) : null;
  }

  search(query: string, options: IconSearchOptions = {}): IconSearchResult {
    const q = normalize(query);
    const found: { icon: IconResult; score: number; order: number }[] = [];
    let order = 0;
    for (const { info, index } of this.#packs.values()) {
      if (options.kind && info.kind !== options.kind) continue;
      if (options.pack && info.prefix !== options.pack) continue;
      for (const icon of index) {
        const score = matchScore(icon, q);
        if (score > 0) found.push({ icon: { pack: info.prefix, name: icon.name }, score, order });
        order += 1;
      }
    }
    // Best matches first; otherwise packs and icons in the order they came.
    found.sort((a, b) => b.score - a.score || a.order - b.order);
    const offset = Math.max(0, Math.floor(options.offset ?? 0));
    const limit = Math.max(0, Math.floor(options.limit ?? DEFAULT_LIMIT));
    return { icons: found.slice(offset, offset + limit).map((f) => f.icon), total: found.length };
  }

  /** Icon `name` of pack `prefix` as SVG text, not yet sanitized; null when there is none. */
  svg(prefix: string, name: string): string | null {
    const entry = this.#packs.get(prefix);
    const icon = entry && resolveIcon(entry.pack, name);
    return icon ? iconSvg(icon) : null;
  }

  addSource(source: IconSource): () => void {
    this.#sources.set(source.id, source);
    this.#changed();
    return () => {
      if (this.#sources.get(source.id) !== source) return;
      this.#sources.delete(source.id);
      this.#changed();
    };
  }

  sources(): IconSourceInfo[] {
    return [...this.#sources.values()].map(({ id, label, online }) =>
      online ? { id, label, online } : { id, label },
    );
  }

  source(id: string): IconSource | undefined {
    return this.#sources.get(id);
  }

  /** Calls `listener` when packs or sources come or go. */
  onChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #changed(): void {
    for (const listener of [...this.#listeners]) listener();
  }
}
