import { committed, databaseOpener, ensureStore, settle } from '../idb';

/** Where autosave keeps documents. `get` resolves to `undefined` when nothing is stored. */
export interface DocumentStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export const AUTOSAVE_DB = 'devella-autosave';
const STORE = 'documents';

/**
 * Documents in IndexedDB, one record per key in the `documents` store of the `devella-autosave`
 * database. Values are stored by structured clone, so a frozen document is stored as is.
 */
export function indexedDbStorage(name: string = AUTOSAVE_DB): DocumentStorage {
  const open = databaseOpener(name, 1, (db) => ensureStore(db, STORE));
  return {
    async get(key) {
      const store = (await open()).transaction(STORE, 'readonly').objectStore(STORE);
      return settle(store.get(key));
    },
    async set(key, value) {
      const tx = (await open()).transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      await committed(tx);
    },
  };
}
