// Where image files live (spec, "Gambar dan penyimpanan aset"): never in the document JSON. The
// document records an asset's metadata and the `ref` its store gave; the store keeps the bytes.
// The host passes a store (`@devella/web` passes IndexedDB); without one, core keeps files in
// memory for the session. Runs without a DOM.
//
// One store may hold the files of many documents (IndexedDB is shared by every document in the
// browser), so a file is only deleted once no document it was kept for uses it any more. Each
// file records the documents (owners) it was kept for; a file kept without an owner, or before
// owners were recorded, is never deleted.

import type { Asset } from '../model';

/** What a store is told about a file it keeps. */
export interface AssetMeta {
  /** The asset id: SHA-256 of the file as imported, hex. */
  hash: string;
  mime: string;
  width: number;
  height: number;
  /** The id of the document the file is kept for: the file is that document's until `retain`. */
  owner?: string;
}

/** Keeps image files by asset id. */
export interface AssetStore {
  /** What the document records as the asset's `store`. */
  readonly kind: Asset['store'];
  /**
   * Keeps `file` and resolves to the ref the document records (an IndexedDB key, a vault path, a
   * bucket key). Keeping a hash the store already has keeps one copy: the same file is stored once.
   * With `meta.owner`, the file is recorded as that document's. Rejects when it cannot keep the
   * file (it is full, or out of reach): the import then fails with `not-stored`.
   */
  put(file: Blob, meta: AssetMeta): Promise<string>;
  /** The file kept under `ref`, or null when this store does not have it (another browser). */
  get(ref: string): Promise<Blob | null>;
  /**
   * Optional cleanup. Document `owner` now uses exactly the asset ids `used`: the files recorded
   * as its that are not in `used` stop being its, and a file no document is recorded for any
   * more is deleted. Files in `used` that have owners are recorded as `owner`'s too. Files never
   * recorded for a document are kept. Without it, files are never deleted.
   */
  retain?(owner: string, used: ReadonlySet<string>): Promise<void>;
}

/** A store that keeps files in memory: they are gone when the page closes. */
export function memoryAssetStore(): AssetStore {
  const files = new Map<string, Blob>();
  // Asset id → the documents it is kept for; ids without an entry have no recorded owner.
  const owners = new Map<string, Set<string>>();
  return {
    kind: 'local',
    async put(file, meta) {
      const isNew = !files.has(meta.hash);
      if (isNew) files.set(meta.hash, file);
      if (meta.owner !== undefined && (isNew || owners.has(meta.hash))) {
        const set = owners.get(meta.hash) ?? new Set();
        set.add(meta.owner);
        owners.set(meta.hash, set);
      }
      return meta.hash;
    },
    async get(ref) {
      return files.get(ref) ?? null;
    },
    async retain(owner, used) {
      for (const [id, set] of owners) {
        if (used.has(id)) set.add(owner);
        else if (set.delete(owner) && set.size === 0) {
          owners.delete(id);
          files.delete(id);
        }
      }
    },
  };
}
