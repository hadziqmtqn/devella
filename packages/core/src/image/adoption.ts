// The pictures of a `.devella` file that is being opened (archive/api.ts). Their files are kept
// before the document is shown, and it may never be: the user cancels, or the host loads another one.
// A store that can hand files over, as this browser's can, keeps them for a stand-in until then, and
// lets go of them when the document is not opened. Any other store is told right away which document
// they are for, and keeps them: it may be open somewhere else. Runs without a DOM.

import type { Asset } from '../model';
import { type AssetStore, type GuardedAssets, isAssetId } from './assets';
import type { AssetCache } from './cache';
import type { AssetCleanup } from './cleanup';
import { newStandIn } from './stand-in';
import type { SvgSanitizer } from './svg';
import { type Turn, upload } from './upload';

export interface AdoptionHost {
  readonly assets: GuardedAssets;
  readonly cache: Pick<AssetCache, 'stored'>;
  readonly cleanup: Pick<AssetCleanup, 'lease'>;
  readonly turn: Turn;
  readonly sanitizeSvg?: SvgSanitizer;
}

/** The files of one document that is being opened. Cleanups wait until it ends. */
export interface Adoption {
  /** Resolves once no cleanup is running: files can be kept then. */
  readonly ready: Promise<void>;
  /**
   * Keeps `file` for `asset`; resolves to where it is kept, or null when it is refused: an SVG
   * without a sanitizer or that the sanitizer refuses, a type pictures are not kept as, or an id no
   * import gives. Rejects when the store cannot keep it, and when it is not `wanted` any more by
   * the time it would go there.
   */
  adopt(
    asset: Asset,
    file: Blob,
    wanted: () => boolean,
  ): Promise<Pick<Asset, 'store' | 'ref'> | null>;
  /** The document is `opened` now, or it will not be. Calling it again does nothing. */
  end(opened: boolean): void;
}

/** Starts keeping the pictures of document `owner`. */
export function startAdoption(host: AdoptionHost, owner: string): Adoption {
  const { assets, cache, sanitizeSvg, turn } = host;
  const lease = host.cleanup.lease();
  const standIn = newStandIn();
  // The stores that keep files for the stand-in: the host may set another one in the middle.
  const holding = new Map<AssetStore, AssetStore>();
  const store: AssetStore = {
    get kind() {
      return assets.kind;
    },
    get: (ref) => assets.get(ref),
    put(file, meta) {
      const now = assets.now();
      if (!now.handOver || !now.retain) return now.put(file, meta);
      holding.set(assets.given(), now);
      return now.put(file, { ...meta, owner: standIn });
    },
  };
  let ended = false;
  return {
    ready: lease.ready,
    async adopt(asset, file, wanted) {
      if (!isAssetId(asset.id)) return null;
      let kept: Blob = file;
      // An SVG from a file is cleaned like any SVG import, or refused without a sanitizer.
      if (asset.kind === 'svg' || /svg/i.test(asset.mime)) {
        if (!sanitizeSvg) return null;
        try {
          kept = new Blob([await sanitizeSvg(await file.text())], { type: 'image/svg+xml' });
        } catch {
          return null;
        }
      } else if (!/^image\/(webp|png|jpeg|gif)$/i.test(asset.mime)) {
        return null;
      }
      const meta = { hash: asset.id, mime: kept.type, width: asset.width, height: asset.height };
      const where = await upload(store, kept, { ...meta, owner }, { turn, wanted });
      // The canvas asks the store for it. Nothing proves that this file belongs to the id, and a
      // store that had one keeps its own: this one must not show in other documents.
      cache.stored(asset.id);
      return where;
    },
    end(opened) {
      if (ended) return;
      ended = true;
      const settled = [...holding.values()].map((held) =>
        // When it fails, the stand-in keeps them: a file too many, never one too few.
        opened ? held.handOver?.(standIn, owner) : held.retain?.(standIn, new Set()),
      );
      void Promise.allSettled(settled).then(() => lease.end());
    },
  };
}
