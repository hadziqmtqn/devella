/** Where autosave keeps documents. `get` resolves to `undefined` when nothing is stored. */
export interface DocumentStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export const AUTOSAVE_DB = 'devella-autosave';
const STORE = 'documents';

const settle = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/**
 * Documents in IndexedDB, one record per key in the `documents` store of the `devella-autosave`
 * database. Values are stored by structured clone, so a frozen document is stored as is.
 */
export function indexedDbStorage(name: string = AUTOSAVE_DB): DocumentStorage {
  let db: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    if (db) return db;
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) {
          request.result.createObjectStore(STORE);
        }
      };
      request.onsuccess = () => {
        const opened = request.result;
        // Another tab upgrading or deleting the database: let it, and reopen on the next call.
        opened.onversionchange = () => {
          opened.close();
          db = null;
        };
        resolve(opened);
      };
      request.onerror = () => reject(request.error);
    });
    // A failed open (private mode, storage blocked) is tried again on the next call.
    opening.catch(() => {
      if (db === opening) db = null;
    });
    db = opening;
    return opening;
  };

  return {
    async get(key) {
      const store = (await open()).transaction(STORE, 'readonly').objectStore(STORE);
      return settle(store.get(key));
    },
    async set(key, value) {
      const tx = (await open()).transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      // The write counts once the transaction commits, not when the request succeeds.
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () =>
          reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError'));
      });
    },
  };
}
