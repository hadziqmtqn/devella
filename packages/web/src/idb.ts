// IndexedDB helpers shared by autosave (documents) and the asset store (picture files).

/** Resolves with a request's result, rejects with its error. */
export const settle = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Creates object store `store` in `db` unless it is there. */
export function ensureStore(db: IDBDatabase, store: string): void {
  if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
}

/** Resolves when `tx` commits: a write counts then, not when its request succeeds. */
export const committed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError'));
  });

/**
 * A function that opens database `name` the first time it is called and hands back the same
 * connection after that. `upgrade` brings an older database (or none) up to `version`; it runs
 * inside the upgrade transaction.
 */
export function databaseOpener(
  name: string,
  version: number,
  upgrade: (db: IDBDatabase, tx: IDBTransaction) => void,
): () => Promise<IDBDatabase> {
  let db: Promise<IDBDatabase> | null = null;
  return () => {
    if (db) return db;
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, version);
      request.onupgradeneeded = () => {
        upgrade(request.result, request.transaction as IDBTransaction);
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
