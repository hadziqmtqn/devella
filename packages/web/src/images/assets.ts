// Picture files in IndexedDB (spec: "Lokal di web (bawaan)"): one record per asset id in the
// `files` store of the `devella-assets` database, shared by every document in this browser, so
// the same file is stored once. Files are stored as their bytes and type, not as Blobs: WebKit
// refuses Blobs in IndexedDB where storage is ephemeral (private windows).

import type { AssetStore } from '@devella/core';
import { committed, databaseOpener, settle } from '../idb';

export const ASSETS_DB = 'devella-assets';

interface StoredFile {
  type: string;
  bytes: ArrayBuffer;
}
const STORE = 'files';

/** An asset store that keeps files in this browser's IndexedDB. */
export function indexedDbAssets(name: string = ASSETS_DB): AssetStore {
  const open = databaseOpener(name, STORE);
  return {
    kind: 'local',
    async put(file, meta) {
      // Read before the transaction opens: it closes once nothing is pending.
      const bytes = await file.arrayBuffer();
      const tx = (await open()).transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      // Kept once: a file already there under this hash is the same file. Put from the request's
      // own callback, while the transaction is surely still active.
      const counting = store.count(meta.hash);
      counting.onsuccess = () => {
        if (counting.result === 0) store.put({ type: file.type, bytes }, meta.hash);
      };
      await committed(tx);
      return meta.hash;
    },
    async get(ref) {
      const store = (await open()).transaction(STORE, 'readonly').objectStore(STORE);
      const record = (await settle(store.get(ref))) as StoredFile | undefined;
      return record?.bytes instanceof ArrayBuffer
        ? new Blob([record.bytes], { type: record.type })
        : null;
    },
  };
}
