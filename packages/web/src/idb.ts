// Opening an IndexedDB database with one object store, shared by autosave (documents) and the
// asset store (picture files).

/** Resolves with a request's result, rejects with its error. */
export const settle = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Resolves when `tx` commits: a write counts then, not when its request succeeds. */
export const committed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError'));
  });

/**
 * A function that opens database `name` (version 1, with object store `store`) the first time it
 * is called and hands back the same connection after that.
 */
export function databaseOpener(name: string, store: string): () => Promise<IDBDatabase> {
  let db: Promise<IDBDatabase> | null = null;
  return () => {
    if (db) return db;
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(store)) {
          request.result.createObjectStore(store);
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
}
