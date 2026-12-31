// Files no picture needs any more (#37). A file stays while the document, or any version of it
// undo or redo can bring back, shows it, or while an import that may use it is still running;
// otherwise the document lets go of it in the asset store (`AssetStore.retain`), which deletes it
// once no document uses it.
//
// Cleanups and imports take turns: a cleanup waits for the imports in progress to land in the
// document (an import's file is not in the document until then), and an import waits for a
// cleanup in progress to finish before it looks for or stores a file (the cleanup may be deleting
// that very file). So no picture ever lands pointing at a file a cleanup just deleted. An
// export holds cleanups off as well, until it has its files: a newer version of its document may be
// loaded meanwhile, which does not show them all. Runs without a DOM.

import type { Element } from '../model';
import type { DocumentStore, Frozen } from '../store';
import type { AssetStore } from './assets';
import { assetIdsOf } from './export';

export interface AssetCleanupHost {
  readonly store: DocumentStore;
  readonly assets: AssetStore;
  /** A cleanup finished: copies of files not in `used` may be gone from the store. */
  forget(used: ReadonlySet<string>): void;
}

/** An import or export in progress, which holds cleanups off until it ends. */
export interface CleanupLease {
  /** Resolves once no cleanup is running: the import may then look for and store files. */
  readonly ready: Promise<void>;
  /**
   * The import landed in the document, or was dropped; the export has its files. Calling it again
   * does nothing.
   */
  end(): void;
  /** Ends by itself in `ms`, unless this is called again before that. */
  endIn(ms: number): void;
}

export class AssetCleanup {
  readonly #host: AssetCleanupHost;
  #leases = 0;
  #running: Promise<void> | null = null;
  // A cleanup was asked for while it had to wait.
  #wanted = false;
  #destroyed = false;
  // The store, owner and files of the last cleanup: the same again has nothing to do.
  #last = '';
  // Asset ids per element list: lists are frozen and shared between undo steps, so each is read
  // once.
  readonly #seen = new WeakMap<readonly Frozen<Element>[], ReadonlySet<string>>();

  constructor(host: AssetCleanupHost) {
    this.#host = host;
  }

  /**
   * Starts an import, or an export, which `stores` no files: cleanups wait until it ends.
   */
  lease(stores = true): CleanupLease {
    this.#leases += 1;
    let ended = false;
    let late: ReturnType<typeof setTimeout> | undefined;
    const end = () => {
      if (ended) return;
      ended = true;
      clearTimeout(late);
      this.#leases -= 1;
      // The import may have stored a file that did not land: look again.
      if (stores) this.#last = '';
      if (this.#leases === 0 && this.#wanted) void this.run();
    };
    const endIn = (ms: number) => {
      clearTimeout(late);
      if (!ended) late = setTimeout(end, ms);
    };
    return { ready: this.#running ?? Promise.resolve(), end, endIn };
  }

  /** The asset ids the document and every version undo or redo can bring back show. */
  used(): Set<string> {
    const used = new Set<string>();
    for (const doc of this.#host.store.reachable()) {
      let ids = this.#seen.get(doc.elements);
      if (!ids) {
        ids = assetIdsOf(doc.elements);
        this.#seen.set(doc.elements, ids);
      }
      for (const id of ids) used.add(id);
    }
    return used;
  }

  /**
   * Lets go of the files nothing needs any more; while imports or exports are running, once they
   * have all ended. Resolves when this cleanup is done, or at once when it has to wait. A store
   * without `retain` keeps every file; only the copies here are let go of, but for the document's.
   */
  run(): Promise<void> {
    const { store, assets } = this.#host;
    if (this.#destroyed) return Promise.resolve();
    if (this.#leases > 0 || this.#running) {
      this.#wanted = true;
      return this.#running ?? Promise.resolve();
    }
    this.#wanted = false;
    const owner = store.document.id;
    const used = this.used();
    const keepsAll = !assets.retain;
    // The host may have set another kind of store since the last one, which has not been told. By
    // kind, since a host may make its store anew at each call.
    const key = [keepsAll ? 'none' : assets.kind, owner, ...[...used].sort()].join(' ');
    if (key === this.#last) return Promise.resolve();
    const running = (assets.retain?.(owner, used) ?? Promise.resolve())
      .then(
        () => {
          this.#last = key;
          // The host may have loaded another document meanwhile: its pictures are shown now.
          const needed = new Set([...used, ...this.used()]);
          if (keepsAll) for (const id of Object.keys(store.document.assets)) needed.add(id);
          this.#host.forget(needed);
        },
        () => {}, // the store could not clean up now: the next cleanup tries again
      )
      .finally(() => {
        this.#running = null;
        if (this.#wanted && this.#leases === 0) void this.run();
      });
    this.#running = running;
    return running;
  }

  /**
   * No cleanup starts from now on, not even one that waits: another editor may have the document
   * open by then, and only that one knows which files are used. It looks for the others itself.
   */
  destroy(): void {
    this.#destroyed = true;
  }

  /** Resolves when no cleanup is running. */
  async idle(): Promise<void> {
    while (this.#running) await this.#running;
  }
}
