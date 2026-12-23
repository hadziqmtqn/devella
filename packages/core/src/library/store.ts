// Where the icon packs the user makes are kept (#260). The host passes a store through the editor
// option `iconPacks`: `@devella/web` keeps them in IndexedDB, the Obsidian plugin can keep them in
// the vault. Without one they last for the session.

import type { IconifyJSON } from './iconify';

/** A place to keep the user's own icon packs, by prefix. */
export interface IconPackStore {
  /** The prefixes of the packs kept. */
  list(): Promise<string[]>;
  /** Pack `prefix` as it was put, or undefined. Checked again when it is read back. */
  get(prefix: string): Promise<unknown>;
  /** Keeps `pack` under its prefix, replacing one there. */
  put(pack: IconifyJSON): Promise<void>;
  delete(prefix: string): Promise<void>;
  /**
   * Calls `listener` with a pack's prefix after that pack was put, changed or deleted, wherever
   * that came from (another editor, the host, sync); open editors then read it again. Returns a
   * function that stops it. Without it, packs are read once, when an editor mounts.
   */
  onChange?(listener: (prefix: string) => void): () => void;
}

/** A store that keeps packs in memory: they last as long as it does. */
export function memoryIconPacks(): IconPackStore {
  const packs = new Map<string, IconifyJSON>();
  return {
    list: async () => [...packs.keys()],
    get: async (prefix) => structuredClone(packs.get(prefix)),
    put: async (pack) => {
      packs.set(pack.prefix, structuredClone(pack));
    },
    delete: async (prefix) => {
      packs.delete(prefix);
    },
  };
}
