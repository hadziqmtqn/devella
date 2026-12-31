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
  /**
   * The asset id: SHA-256 of the file as imported, 64 lower-case hex digits. The file kept is not
   * that one but what was made of it, so nothing proves that the two belong together: a file kept
   * under a hash must not be replaced by a later one.
   */
  hash: string;
  mime: string;
  width: number;
  height: number;
  /** The id of the document the file is kept for: the file is that document's until `retain`. */
  owner?: string;
}

/** Keeps image files by asset id. */
export interface AssetStore {
  /**
   * What the document records as the asset's `store`: `proxy` for files behind the app's own
   * server, `vault` for files in a vault, `local` for files on this device.
   */
  readonly kind: Asset['store'];
  /**
   * Keeps `file` and resolves to the ref the document records (an IndexedDB key, a vault path, a
   * bucket key). Keeping a hash the store already has keeps one copy: the same file is stored once.
   * With `meta.owner`, the file is recorded as that document's. Rejects when it cannot keep the
   * file (it is full, or out of reach): the import then fails with `not-stored`.
   */
  put(file: Blob, meta: AssetMeta): Promise<string>;
  /**
   * The file kept under `ref`, or null when this store does not have it (another browser). `ref`
   * comes from the document, which someone else may have made. A few files are asked for at a time,
   * so each call must end: one that never does holds up the rest.
   */
  get(ref: string): Promise<Blob | null>;
  /**
   * Optional cleanup. Document `owner` now uses exactly the asset ids `used`: the files recorded
   * as its that are not in `used` stop being its, and a file no document is recorded for any
   * more is deleted. Files in `used` that have owners are recorded as `owner`'s too. Files never
   * recorded for a document are kept. Without it, files are never deleted. Imports wait for a
   * cleanup in progress, so it must end.
   */
  retain?(owner: string, used: ReadonlySet<string>): Promise<void>;
  /**
   * Optional, for a store with `retain`: the files recorded as `from`'s are `to`'s from now on. With
   * it, the pictures of a `.devella` file are put for a stand-in (an `owner` that is no document),
   * handed over once the document is open, and let go of when it is not opened after all. Without
   * it, they are put for the document right away, and stay. When the page goes away in the middle,
   * nobody says so: a store that outlives it goes by `standInAge`.
   */
  handOver?(from: string, to: string): Promise<void>;
}

/**
 * Whether `id` is an asset id as an import makes them, SHA-256 in lower-case hex. One from a file
 * someone else made can be anything, and hosts put it into the address they send the picture to.
 */
export const isAssetId = (id: string): boolean => /^[0-9a-f]{64}$/.test(id);

const KINDS: readonly unknown[] = ['local', 'vault', 'proxy'] satisfies Asset['store'][];

/**
 * Throws a `TypeError` when `store` is no asset store. A `kind` that is not one of the three would
 * be written into the document, which then could not be opened again.
 */
export function checkAssetStore(store: AssetStore): void {
  if (!KINDS.includes(store?.kind)) {
    throw new TypeError("An asset store's `kind` must be 'local', 'vault' or 'proxy'");
  }
  if (typeof store.put !== 'function' || typeof store.get !== 'function') {
    throw new TypeError('An asset store must have `put` and `get`');
  }
}

// By what a file has, not `instanceof`: it may come from another window of the app.
const isFile = (value: unknown): value is Blob => {
  const file = value as Partial<Blob> | null;
  return typeof file?.type === 'string' && typeof file.slice === 'function';
};

/** The host's store as the editor uses it. */
export interface GuardedAssets extends AssetStore {
  /** The store there is at this moment, for a call that may be made once there is another. */
  now(): AssetStore;
  /** The host's own object for it, to tell whether it has set another one. */
  given(): AssetStore;
}

/**
 * The host's store, with everything that can go wrong in it as a rejection: a method that throws
 * instead of rejecting, a `put` that gives no ref (a document without one could not be opened
 * again), and a `get` that gives something other than a file. When `given` is a function, each call
 * goes to the store it gives by then. Without one (also null, which hosts in plain JavaScript pass),
 * files are kept in memory. Throws a `TypeError` for what is no store.
 */
export function guardedAssets(host?: AssetStore | (() => AssetStore) | null): GuardedAssets {
  const given = host ?? memoryAssetStore();
  const changes = typeof given === 'function';
  const current = (): AssetStore => {
    const store = changes ? given() : given;
    checkAssetStore(store);
    return store;
  };
  const guarded: GuardedAssets = {
    get kind() {
      return current().kind;
    },
    async put(file, meta) {
      const ref: unknown = await current().put(file, meta);
      if (typeof ref !== 'string' || ref === '') {
        throw new TypeError("An asset store's `put` must resolve to the file's ref, a string");
      }
      return ref;
    },
    async get(ref) {
      const file: unknown = (await current().get(ref)) ?? null;
      if (file !== null && !isFile(file)) {
        throw new TypeError("An asset store's `get` must resolve to a Blob or null");
      }
      return file;
    },
    // None when the store has none: it keeps every file.
    get retain() {
      let store: AssetStore;
      try {
        store = current();
      } catch {
        return undefined; // `put` and `get` say what is wrong with it
      }
      if (!store.retain) return undefined;
      return async (owner: string, used: ReadonlySet<string>) => {
        await store.retain?.(owner, used);
      };
    },
    // As `retain`: none when the store has none.
    get handOver() {
      let store: AssetStore;
      try {
        store = current();
      } catch {
        return undefined;
      }
      if (!store.handOver) return undefined;
      return async (from: string, to: string) => {
        await store.handOver?.(from, to);
      };
    },
    now: () => (changes ? guardedAssets(current()) : guarded),
    given: () => (changes ? given() : given),
  };
  current(); // throws now rather than at the first picture
  return guarded;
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
    async handOver(from, to) {
      for (const set of owners.values()) if (set.delete(from)) set.add(to);
    },
  };
}
