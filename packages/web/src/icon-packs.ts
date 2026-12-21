// The user's own icon packs (#260) in IndexedDB: one record per pack prefix in the `packs` store of
// the `devella-icon-packs` database, shared by every editor in this browser. Packs are stored as
// their IconifyJSON by structured clone; core checks them again when it reads them back.

import type { IconPackStore } from '@devella/core';
import { committed, databaseOpener, ensureStore, settle } from './idb';

export const ICON_PACKS_DB = 'devella-icon-packs';
const STORE = 'packs';

/** An icon pack store that keeps the user's packs in this browser's IndexedDB. */
export function indexedDbIconPacks(name: string = ICON_PACKS_DB): IconPackStore {
  const open = databaseOpener(name, 1, (db) => ensureStore(db, STORE));
  const write = async (change: (store: IDBObjectStore) => void) => {
    const tx = (await open()).transaction(STORE, 'readwrite');
    change(tx.objectStore(STORE));
    await committed(tx);
  };
  return {
    async list() {
      const store = (await open()).transaction(STORE, 'readonly').objectStore(STORE);
      return (await settle(store.getAllKeys())).map(String);
    },
    async get(prefix) {
      const store = (await open()).transaction(STORE, 'readonly').objectStore(STORE);
      return settle(store.get(prefix));
    },
    put: (pack) => write((store) => store.put(pack, pack.prefix)),
    delete: (prefix) => write((store) => store.delete(prefix)),
  };
}
