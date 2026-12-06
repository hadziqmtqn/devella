// Where image files live (spec, "Gambar dan penyimpanan aset"): never in the document JSON. The
// document records an asset's metadata and the `ref` its store gave; the store keeps the bytes.
// The host passes a store (`@devella/web` passes IndexedDB); without one, core keeps files in
// memory for the session. Runs without a DOM.

import type { Asset } from '../model';

/** What a store is told about a file it keeps. */
export interface AssetMeta {
  /** The asset id: SHA-256 of the file as imported, hex. */
  hash: string;
  mime: string;
  width: number;
  height: number;
}

/** Keeps image files by asset id. */
export interface AssetStore {
  /** What the document records as the asset's `store`. */
  readonly kind: Asset['store'];
  /**
   * Keeps `file` and resolves to the ref the document records (an IndexedDB key, a vault path, a
   * bucket key). Keeping a hash the store already has keeps one copy: the same file is stored once.
   */
  put(file: Blob, meta: AssetMeta): Promise<string>;
  /** The file kept under `ref`, or null when this store does not have it (another browser). */
  get(ref: string): Promise<Blob | null>;
}

/** A store that keeps files in memory: they are gone when the page closes. */
export function memoryAssetStore(): AssetStore {
  const files = new Map<string, Blob>();
  return {
    kind: 'local',
    async put(file, meta) {
      if (!files.has(meta.hash)) files.set(meta.hash, file);
      return meta.hash;
    },
    async get(ref) {
      return files.get(ref) ?? null;
    },
  };
}
