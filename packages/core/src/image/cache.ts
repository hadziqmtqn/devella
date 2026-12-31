// The editor's picture files: loaded from the asset store the first time the canvas draws a
// picture, a few at a time (turns.ts), held as object URLs, and asked for again by nothing until
// the editor goes. A file just imported is shown from its local copy at once. Browser only (object
// URLs), like the view.
//
// A store can be out of reach (a server, with no connection). Its picture shows as missing then,
// and redraws do not ask again. Whoever needs the file itself does (an export, a `.devella` file);
// a preview (the Library) does too, but only once in a while. When the file comes, the canvas shows
// it as well.
//
// A file is the same whatever document shows it, but where it is kept is the document's to say (its
// asset's `ref`): that one place did not have it says nothing about another.

import type { Document } from '../model';
import type { Frozen } from '../store';
import type { AssetStore, GuardedAssets } from './assets';
import type { ImageSources } from './sources';
import { takeTurns } from './turns';

/** How long previews leave a store alone that failed to give a file, ms. */
export const PREVIEW_RETRY_MS = 30_000;

export interface AssetCacheHost {
  readonly store: AssetStore & Partial<Pick<GuardedAssets, 'now'>>;
  /** The document being drawn: its asset metadata says where each file is kept. */
  document(): Frozen<Document>;
  /** The page's `URL`, for object URLs. */
  readonly urls: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
  /** A file finished loading, or was found missing: pictures are drawn again. */
  changed(): void;
}

// `file` as the image type the document has for it, when it came without one: a server that was not
// told the type sends `application/octet-stream`, and no browser draws an SVG file sent as that.
const typed = (file: Blob, mime: string): Blob =>
  file.type.startsWith('image/') || !mime.startsWith('image/')
    ? file
    : file.slice(0, file.size, mime);

/** Where a file was looked for: under `ref`, for document `doc`, whose store may be its own. */
export interface Place {
  readonly ref: string;
  readonly doc: string;
}

/** A file that was not to be had there. */
interface Miss extends Place {
  /** When the store failed to give it; null when the store does not have it. */
  readonly failed: number | null;
}

interface Loading extends Place {
  file: Promise<Blob | null>;
  /** Someone needs the file itself, whatever the canvas shows by the time its turn comes. */
  needed: boolean;
}

export class AssetCache implements ImageSources {
  readonly #host: AssetCacheHost;
  readonly #turn = takeTurns();
  // Each by asset id.
  readonly #urls = new Map<string, string>();
  readonly #files = new Map<string, Blob>();
  // Where the store had the file, or got it.
  readonly #places = new Map<string, Place>();
  readonly #missing = new Map<string, Miss>();
  readonly #loading = new Map<string, Loading>();
  #destroyed = false;

  constructor(host: AssetCacheHost) {
    this.#host = host;
  }

  href(assetId: string): string | null | undefined {
    const url = this.#urls.get(assetId);
    if (url) return url;
    if (this.#miss(assetId)) return null;
    void this.#ask(assetId, false);
    return undefined;
  }

  elsewhere(assetId: string): boolean {
    const store = this.#host.document().assets[assetId]?.store;
    return store !== undefined && store !== 'local';
  }

  /**
   * Asset `assetId`'s file, loaded from the store the first time; null when it is not there, or
   * when the store fails, which the next call tries again.
   */
  file(assetId: string): Promise<Blob | null> {
    return this.#ask(assetId, true);
  }

  /**
   * As `file`, for a preview drawn again and again: a store that just failed is left alone. Null
   * also when the document is gone before the file's turn comes.
   */
  preview(assetId: string): Promise<Blob | null> {
    const failed = this.#miss(assetId)?.failed ?? null;
    const rests = failed !== null && Date.now() - failed < PREVIEW_RETRY_MS;
    return rests ? Promise.resolve(null) : this.#ask(assetId, false);
  }

  /** Whether asset `assetId`'s file is at hand. */
  has(assetId: string): boolean {
    return this.#files.has(assetId);
  }

  /**
   * Whether it is at hand, and the store has it where the document says. A copy that came with
   * another document proves nothing about that, nor does a document from when the host kept its
   * files in another kind of store. By kind, since a host may make its store anew at each call.
   */
  stands(assetId: string): boolean {
    const place = this.#places.get(assetId);
    if (!place || !this.#current(assetId, place)) return false;
    try {
      return this.#host.document().assets[assetId]?.store === this.#host.store.kind;
    } catch {
      return false; // no store: `put` says so
    }
  }

  /**
   * Holds `file` as asset `assetId`'s: an import's local copy, or a file the store gave. `place` is
   * where the store has it.
   */
  keep(assetId: string, file: Blob, place: Place): void {
    if (this.#destroyed) return;
    this.#places.set(assetId, place);
    if (this.#files.has(assetId)) return;
    this.#files.set(assetId, file);
    this.#urls.set(assetId, this.#host.urls.createObjectURL(file));
    this.#missing.delete(assetId);
    this.#host.changed();
  }

  /** The store has asset `assetId`'s file from now on, whatever it answered before. */
  stored(assetId: string): void {
    const asked = this.#loading.delete(assetId);
    if ((this.#missing.delete(assetId) || asked) && !this.#destroyed) this.#host.changed();
  }

  /**
   * Lets go of the files of assets not in `used`: a cleanup may have deleted them from the store,
   * so an import of the same file stores it again rather than trusting this copy.
   */
  forgetExcept(used: ReadonlySet<string>): void {
    for (const id of this.#missing.keys()) if (!used.has(id)) this.#missing.delete(id);
    for (const [id, url] of this.#urls) {
      if (used.has(id)) continue;
      this.#host.urls.revokeObjectURL(url);
      this.#urls.delete(id);
      this.#files.delete(id);
      this.#places.delete(id);
    }
  }

  /** Lets go of every object URL. */
  destroy(): void {
    this.#destroyed = true;
    for (const url of this.#urls.values()) this.#host.urls.revokeObjectURL(url);
    this.#urls.clear();
    this.#files.clear();
    this.#places.clear();
    this.#missing.clear();
  }

  // Where the document says asset `assetId`'s file is.
  #ref(assetId: string): string {
    return this.#host.document().assets[assetId]?.ref ?? assetId;
  }

  // That the file was not to be had from where the document says it is, if so.
  #miss(assetId: string): Miss | undefined {
    const miss = this.#missing.get(assetId);
    return miss && this.#current(assetId, miss) ? miss : undefined;
  }

  // Whether the document shown now has asset `assetId` in that place.
  #current(assetId: string, { doc, ref }: Place): boolean {
    return doc === this.#host.document().id && ref === this.#ref(assetId);
  }

  #ask(assetId: string, needed: boolean): Promise<Blob | null> {
    const known = this.#files.get(assetId);
    if (known) return Promise.resolve(known);
    if (this.#miss(assetId)?.failed === null) return Promise.resolve(null);
    const loading = this.#loading.get(assetId);
    if (loading && this.#current(assetId, loading)) {
      loading.needed ||= needed;
      return loading.file;
    }
    const place = { ref: this.#ref(assetId), doc: this.#host.document().id };
    const asked: Loading = { ...place, needed, file: Promise.resolve(null) };
    this.#loading.set(assetId, asked);
    asked.file = this.#load(assetId, asked);
    return asked.file;
  }

  // Never rejects.
  async #load(assetId: string, asked: Loading): Promise<Blob | null> {
    const { ref, doc } = asked;
    const mime = this.#host.document().assets[assetId]?.mime ?? '';
    let file: Blob | null = null;
    let failed: number | null = null;
    let skipped = false;
    try {
      const { store } = this.#host;
      const before = store.now?.() ?? store;
      const got = await this.#turn(async () => {
        // Its turn may come long after another document was loaded, whose pictures wait behind it,
        // and which may have come with a store of its own.
        const late = this.#destroyed || !this.#current(assetId, asked);
        skipped = late && !asked.needed;
        return skipped ? null : (late ? before : store).get(ref);
      });
      file = got && typed(got, mime);
    } catch {
      failed = Date.now();
    }
    // Asked for from another place meanwhile: that answer is the one that counts.
    const latest = this.#loading.get(assetId) === asked;
    if (latest) this.#loading.delete(assetId);
    if (file) this.keep(assetId, file, { ref, doc });
    else if (latest && !skipped && !this.#destroyed && !this.#files.has(assetId)) {
      const shown = this.#miss(assetId) !== undefined;
      this.#missing.set(assetId, { ref, doc, failed });
      if (!shown) this.#host.changed();
    }
    return file;
  }
}
