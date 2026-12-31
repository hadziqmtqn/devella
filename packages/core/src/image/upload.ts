// Putting a picture's file in the asset store, for every import: picture files, icons and the
// pictures of a `.devella` file. Runs without a DOM.

import type { Asset } from '../model';
import type { AssetMeta, AssetStore } from './assets';

/** Runs work when its turn comes (turns.ts). */
export type Turn = <T>(work: () => Promise<T>) => Promise<T>;

export interface UploadOptions {
  /** Shared by all uploads of an editor, so that a store gets a few at a time. At once without it. */
  readonly turn?: Turn;
  /** Asked right before the file goes: false when nobody waits for it any more. */
  wanted?(): boolean;
}

/**
 * Puts `file` in `store` and resolves to where it is kept. Rejects as `put` does, and when the file
 * is not wanted by the time its turn comes: the host may show another document then, and have set
 * that one's store, where this file does not belong.
 */
export function upload(
  store: AssetStore,
  file: Blob,
  meta: AssetMeta,
  { turn = (work) => work(), wanted }: UploadOptions = {},
): Promise<Pick<Asset, 'store' | 'ref'>> {
  return turn(async () => {
    if (wanted?.() === false) throw new Error('The picture is not wanted any more');
    // Read before the file goes: the host may set another store while it is on its way.
    const { kind } = store;
    return { store: kind, ref: await store.put(file, meta) };
  });
}
