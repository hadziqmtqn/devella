// Picture files in IndexedDB (spec: "Lokal di web (bawaan)"): one record per asset id in the
// `files` store of the `devella-assets` database, shared by every document in this browser, so
// the same file is stored once. Files are stored as their bytes and type, not as Blobs: WebKit
// refuses Blobs in IndexedDB where storage is ephemeral (private windows).
//
// The `owners` store records, per asset id, the documents the file was kept for (#37). `retain`
// lets a document go of the files it no longer uses, and deletes a file once no document is left.
// Files without an owners record (kept before version 2, or without an owner) are never deleted:
// some document saved elsewhere may still show them.
//
// The pictures of a `.devella` file that is being opened are kept for a stand-in (#345). When the tab
// is closed in the middle they stay behind, and are let go of a day later.

import { type AssetStore, STAND_IN, standInAge } from '@devella/core';
import { committed, databaseOpener, ensureStore, settle } from '../idb';

export const ASSETS_DB = 'devella-assets';

interface StoredFile {
  type: string;
  bytes: ArrayBuffer;
}
interface StoredOwners {
  owners: string[];
}
const FILES = 'files';
const OWNERS = 'owners';
const BY_OWNER = 'owner';
/** After this long, no tab is still opening the file a stand-in keeps pictures of. */
const STAND_IN_MS = 24 * 60 * 60 * 1000;
const leftBehind = (owner: string) => (standInAge(owner) ?? 0) > STAND_IN_MS;

/** An asset store that keeps files in this browser's IndexedDB. */
export function indexedDbAssets(name: string = ASSETS_DB): AssetStore {
  const open = databaseOpener(name, 2, (db) => {
    ensureStore(db, FILES);
    if (!db.objectStoreNames.contains(OWNERS)) {
      db.createObjectStore(OWNERS).createIndex(BY_OWNER, 'owners', { multiEntry: true });
    }
  });
  // A read-write transaction over files and owners: writes in it happen together or not at all.
  const write = async () => {
    const tx = (await open()).transaction([FILES, OWNERS], 'readwrite');
    return { tx, files: tx.objectStore(FILES), owners: tx.objectStore(OWNERS) };
  };
  // Reads asset `id`'s owners record (undefined when it has none) and hands it to `then`, inside
  // the transaction.
  const withOwners = (
    owners: IDBObjectStore,
    id: string,
    then: (record: StoredOwners | undefined) => void,
  ) => {
    const reading = owners.get(id);
    reading.onsuccess = () => then(reading.result as StoredOwners | undefined);
  };

  // Records that asset `id` is for `rest` only, and deletes its file when that is nobody.
  const keepFor = (owners: IDBObjectStore, files: IDBObjectStore, id: string, rest: string[]) => {
    if (rest.length > 0) {
      owners.put({ owners: rest } satisfies StoredOwners, id);
      return;
    }
    owners.delete(id);
    files.delete(id);
  };

  // Lets go of what tabs left behind, once for each page.
  let swept = false;
  const sweep = async () => {
    if (swept) return;
    swept = true;
    const { tx, files, owners } = await write();
    const names = IDBKeyRange.bound(STAND_IN, `${STAND_IN}\uffff`);
    const listing = owners.index(BY_OWNER).getAllKeys(names);
    listing.onsuccess = () => {
      for (const id of new Set(listing.result as string[])) {
        withOwners(owners, id, (record) => {
          const rest = (record?.owners ?? []).filter((owner) => !leftBehind(owner));
          if (rest.length !== record?.owners.length) keepFor(owners, files, id, rest);
        });
      }
    };
    await committed(tx);
  };

  return {
    kind: 'local',
    async put(file, meta) {
      // Read before the transaction opens: it closes once nothing is pending.
      const bytes = await file.arrayBuffer();
      const { tx, files, owners } = await write();
      const { hash, owner } = meta;
      // Kept once: a file already there under this hash is the same file. Written from the
      // request's own callback, while the transaction is surely still active.
      const counting = files.count(hash);
      counting.onsuccess = () => {
        if (counting.result === 0) {
          files.put({ type: file.type, bytes } satisfies StoredFile, hash);
          if (owner !== undefined) owners.put({ owners: [owner] } satisfies StoredOwners, hash);
        } else if (owner !== undefined) {
          withOwners(owners, hash, (record) => {
            if (record && !record.owners.includes(owner)) {
              owners.put({ owners: [...record.owners, owner] } satisfies StoredOwners, hash);
            }
          });
        }
      };
      await committed(tx);
      return hash;
    },
    async get(ref) {
      const store = (await open()).transaction(FILES, 'readonly').objectStore(FILES);
      const record = (await settle(store.get(ref))) as StoredFile | undefined;
      return record?.bytes instanceof ArrayBuffer
        ? new Blob([record.bytes], { type: record.type })
        : null;
    },
    async retain(owner, used) {
      const { tx, files, owners } = await write();
      const listing = owners.index(BY_OWNER).getAllKeys(owner);
      listing.onsuccess = () => {
        const held = new Set(listing.result as string[]);
        for (const id of held) {
          if (used.has(id)) continue;
          withOwners(owners, id, (record) => {
            const rest = (record?.owners ?? []).filter((o) => o !== owner);
            keepFor(owners, files, id, rest);
          });
        }
        for (const id of used) {
          if (held.has(id)) continue;
          withOwners(owners, id, (record) => {
            if (record)
              owners.put({ owners: [...record.owners, owner] } satisfies StoredOwners, id);
          });
        }
      };
      await committed(tx);
      // After it: the document's files are recorded as its by now, whatever became of a stand-in.
      await sweep().catch(() => {});
    },
    async handOver(from, to) {
      const { tx, owners } = await write();
      const listing = owners.index(BY_OWNER).getAllKeys(from);
      listing.onsuccess = () => {
        for (const id of listing.result as string[]) {
          withOwners(owners, id, (record) => {
            const rest = (record?.owners ?? []).filter((o) => o !== from && o !== to);
            owners.put({ owners: [...rest, to] } satisfies StoredOwners, id);
          });
        }
      };
      await committed(tx);
    },
  };
}
