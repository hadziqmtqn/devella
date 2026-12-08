// The editor's picture files: loaded from the asset store the first time the canvas draws a
// picture, held as object URLs, and asked for again by nothing until the editor goes. A file
// just imported is shown from its local copy at once. Browser only (object URLs), like the view.

import type { Document } from '../model';
import type { Frozen } from '../store';
import type { AssetStore } from './assets';
import type { ImageSources } from './sources';

export interface AssetCacheHost {
  readonly store: AssetStore;
  /** The document being drawn: its asset metadata says where each file is kept. */
  document(): Frozen<Document>;
  /** The page's `URL`, for object URLs. */
  readonly urls: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
  /** A file finished loading, or was found missing: pictures are drawn again. */
  changed(): void;
}

export class AssetCache implements ImageSources {
  readonly #host: AssetCacheHost;
  // Asset id → object URL, or null when the store does not have the file.
  readonly #urls = new Map<string, string | null>();
  readonly #files = new Map<string, Blob>();
  readonly #loading = new Map<string, Promise<Blob | null>>();
  #destroyed = false;

  constructor(host: AssetCacheHost) {
    this.#host = host;
  }

  href(assetId: string): string | null | undefined {
    if (this.#urls.has(assetId)) return this.#urls.get(assetId);
    void this.file(assetId);
    return undefined;
  }

  /** Asset `assetId`'s file, loaded from the store the first time; null when it is not there. */
  file(assetId: string): Promise<Blob | null> {
    const known = this.#files.get(assetId);
    if (known) return Promise.resolve(known);
    if (this.#urls.get(assetId) === null) return Promise.resolve(null);
    let loading = this.#loading.get(assetId);
    if (!loading) {
      const ref = this.#host.document().assets[assetId]?.ref ?? assetId;
      loading = this.#host.store.get(ref).then(
        (blob) => blob,
        () => null,
      );
      this.#loading.set(assetId, loading);
      void loading.then((blob) => {
        this.#loading.delete(assetId);
        if (blob) this.keep(assetId, blob);
        else if (!this.#destroyed && !this.#files.has(assetId)) {
          this.#urls.set(assetId, null);
          this.#host.changed();
        }
      });
    }
    return loading;
  }

  /** Whether asset `assetId`'s file is at hand. */
  has(assetId: string): boolean {
    return this.#files.has(assetId);
  }

  /** Holds `file` as asset `assetId`'s (an import's local copy, or a file the store gave). */
  keep(assetId: string, file: Blob): void {
    if (this.#destroyed || this.#files.has(assetId)) return;
    this.#files.set(assetId, file);
    this.#urls.set(assetId, this.#host.urls.createObjectURL(file));
    this.#host.changed();
  }

  /**
   * Lets go of the files of assets not in `used`: a cleanup may have deleted them from the store,
   * so an import of the same file stores it again rather than trusting this copy.
   */
  forgetExcept(used: ReadonlySet<string>): void {
    for (const [id, url] of this.#urls) {
      if (used.has(id)) continue;
      if (url) this.#host.urls.revokeObjectURL(url);
      this.#urls.delete(id);
      this.#files.delete(id);
    }
  }

  /** Lets go of every object URL. */
  destroy(): void {
    this.#destroyed = true;
    for (const url of this.#urls.values()) if (url) this.#host.urls.revokeObjectURL(url);
    this.#urls.clear();
    this.#files.clear();
  }
}
