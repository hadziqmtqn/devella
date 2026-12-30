import {
  type AssetStore,
  checkAssetStore,
  createEditor,
  type Document,
  downloadFile,
  type Editor,
  type EditorChangeEvent,
  type FileSaver,
  type FontSource,
  type Frozen,
  type IconPackStore,
  type ImageProcessor,
  parseTheme,
  registerFonts,
  resolveFonts,
  type SvgSanitizer,
  type ThemeChangeEvent,
  type ThemeSetting,
  type UiOptions,
} from '@devella/core';
import { Autosave, type AutosaveStep } from './autosave/autosave';
import { type DocumentStorage, indexedDbStorage } from './autosave/indexeddb';
import { browserClipboard } from './clipboard';
import { indexedDbIconPacks } from './icon-packs';
import { indexedDbAssets } from './images/assets';
import { latestAssets } from './images/latest';
import { defaultSvgSanitizer } from './images/sanitize';
import { imageWorker } from './images/worker';

export const TAG_NAME = 'devella-canvas';

// Lets the module be imported where HTMLElement does not exist (server rendering, Node tests);
// the element can only be defined in a browser.
const Base: typeof HTMLElement =
  typeof HTMLElement === 'undefined' ? (class {} as typeof HTMLElement) : HTMLElement;

let sharedStorage: DocumentStorage | null = null;
const storage = (): DocumentStorage => {
  sharedStorage ??= indexedDbStorage();
  return sharedStorage;
};

// One image worker for every editor on the page, and one asset store for those without their own.
let sharedProcessor: ImageProcessor | null = null;
const imageProcessor = () => {
  sharedProcessor ??= imageWorker();
  return sharedProcessor;
};
let sharedAssets: AssetStore | null = null;
const browserAssets = () => {
  sharedAssets ??= indexedDbAssets();
  return sharedAssets;
};

// The icon packs the user makes in the Library, kept for every editor on the page.
let sharedIconPacks: IconPackStore | null = null;
const iconPacks = () => {
  sharedIconPacks ??= indexedDbIconPacks();
  return sharedIconPacks;
};

const STYLE = `
:host { display: block; position: relative; overflow: hidden; background: #efeef5; }
:host([hidden]) { display: none; }
.root { position: absolute; inset: 0; }
`;

/**
 * `<devella-canvas>`: the Devella editor as a custom element. Set `document` to show a saved
 * document; listen for `devella-change` (its `detail` has `document` and `origin`) to save it.
 * Or set `autosave="<key>"` to have the element keep the document in IndexedDB itself.
 * `theme="system|light|dark"` sets the theme (see `theme`). `toolbar` and `ui` turn the built-in
 * UI off, whole or in parts.
 */
export class DevellaCanvas extends Base {
  static observedAttributes: string[] = ['autosave', 'theme'];

  #root: HTMLDivElement | null = null;
  #editor: Editor | null = null;
  // Set before the element is on the page, or kept while it is off the page.
  #document: unknown;
  #autosave: Autosave | null = null;
  // A stored document may still be shown: nothing has set, loaded or changed the document yet.
  #mayRestore = true;
  #fonts: readonly FontSource[] | undefined;
  #svgSanitizer: SvgSanitizer = defaultSvgSanitizer;
  #assets: AssetStore | undefined;
  #fileSaver: FileSaver | undefined;
  #toolbar = true;
  #ui: UiOptions | undefined;

  /** The current document (frozen), or the one waiting to be shown. */
  get document(): Frozen<Document> | undefined {
    return this.#editor ? this.#editor.getDocument() : (this.#document as Frozen<Document>);
  }

  /** Shows a saved document; it is validated and migrated, and undo history starts over. */
  set document(value: unknown) {
    this.#mayRestore = false;
    this.#autosave?.supersede();
    if (this.#editor) this.#editor.load(value);
    else this.#document = value;
  }

  /**
   * The editor while the element is on the page (null otherwise), for methods the element does
   * not forward, such as `addSheet` or `setCanvas`.
   */
  get editor(): Editor | null {
    return this.#editor;
  }

  /**
   * Fonts to add, or to use instead of a bundled font with the same name: the `fonts` option of
   * `createEditor`. Best set before the element is on the page. Set later, the fonts are added to
   * the page at once; a bundled font it replaces stays on the page too.
   */
  get fonts(): readonly FontSource[] | undefined {
    return this.#fonts;
  }

  set fonts(value: readonly FontSource[] | undefined) {
    if (this.#editor) registerFonts(this.ownerDocument, value);
    // Checks the entries now, rather than when the element connects.
    else resolveFonts(value);
    this.#fonts = value;
  }

  /**
   * Cleans SVG files before they are imported (the `svgSanitizer` option of `createEditor`):
   * DOMPurify with its SVG profile by default (`domPurifySvgSanitizer`). A host may set its own;
   * setting null or undefined brings the default back, so sanitizing cannot be turned off. Takes
   * effect for imports from then on.
   */
  get svgSanitizer(): SvgSanitizer {
    return this.#svgSanitizer;
  }

  set svgSanitizer(value: SvgSanitizer | null | undefined) {
    this.#svgSanitizer = value ?? defaultSvgSanitizer;
  }

  /**
   * Where picture files are kept (the `assets` option of `createEditor`), for example on the app's
   * own server. Without one, in this browser's IndexedDB; setting null or undefined brings that
   * back. Set it before `document`, or before the element joins the page: pictures are looked for
   * as soon as they are drawn. Set later, it takes the calls from then on, but pictures already
   * looked for are not looked for again.
   */
  get assets(): AssetStore | undefined {
    return this.#assets;
  }

  set assets(value: AssetStore | null | undefined) {
    if (value) checkAssetStore(value);
    this.#assets = value ?? undefined;
  }

  /**
   * Saves the files the built-in UI makes, exports and `.devella` files (the `fileSaver` option of
   * `createEditor`), for example into the app's own storage. Without one the browser downloads
   * them; setting null or undefined brings that back. Takes effect for files saved from then on.
   */
  get fileSaver(): FileSaver | undefined {
    return this.#fileSaver;
  }

  set fileSaver(value: FileSaver | null | undefined) {
    this.#fileSaver = value ?? undefined;
  }

  /**
   * False hides the whole built-in UI (the `toolbar` option of `createEditor`). Read when the
   * element joins the page: set it before then. Changed while on the page, it takes effect the
   * next time the element is put on the page (remove and re-add it; the document is kept).
   */
  get toolbar(): boolean {
    return this.#toolbar;
  }

  set toolbar(value: boolean) {
    this.#toolbar = value !== false;
  }

  /**
   * Hides parts of the built-in UI, for example `{ zoom: false }` (the `ui` option of
   * `createEditor`). Read when the element joins the page, like `toolbar`, except `insets` (the
   * room kept clear for a host's bar): those apply at once.
   */
  get ui(): UiOptions | undefined {
    return this.#ui;
  }

  set ui(value: UiOptions | undefined) {
    this.#ui = value ? { ...value } : undefined;
    this.#editor?.setUiInsets(this.#ui?.insets ?? {});
  }

  load(document: unknown): void {
    this.document = document;
  }

  getDocument(): Frozen<Document> | undefined {
    return this.document;
  }

  /**
   * Key the document is autosaved under in IndexedDB, or null when autosave is off. On first
   * connect the document stored under it is shown, unless the host set `document` first.
   */
  get autosave(): string | null {
    return this.getAttribute('autosave');
  }

  set autosave(key: string | null) {
    if (key === null) this.removeAttribute('autosave');
    else this.setAttribute('autosave', key);
  }

  /**
   * The theme of the canvas and the built-in UI, reflected as the `theme` attribute: `system`
   * follows the system's light or dark mode, `light` and `dark` force one (`auto` is read as
   * `system`). Set, it wins over the choice the user made in the built-in UI on an earlier visit;
   * the user can still change it for the session. Without it the user's choice applies, else
   * `system`. Reads the editor's current setting while the element is on the page. Listen for
   * `devella-themechange` to hear of changes.
   */
  get theme(): ThemeSetting | null {
    return this.#editor?.getTheme() ?? parseTheme(this.getAttribute('theme'));
  }

  set theme(value: ThemeSetting | 'auto' | null) {
    if (value === null) this.removeAttribute('theme');
    else this.setAttribute('theme', value);
  }

  undo(): boolean {
    return this.#editor?.undo() ?? false;
  }

  redo(): boolean {
    return this.#editor?.redo() ?? false;
  }

  connectedCallback(): void {
    if (!this.#root) {
      const shadow = this.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = STYLE;
      this.#root = document.createElement('div');
      this.#root.className = 'root';
      shadow.append(style, this.#root);
    }
    if (this.#editor) return;
    this.#editor = createEditor(this.#root, {
      document: this.#document,
      fonts: this.#fonts,
      clipboard: browserClipboard(),
      // Asked at each call, so a store set later still applies.
      assets: latestAssets(() => this.#assets ?? browserAssets()),
      imageProcessor: imageProcessor(),
      iconPacks: iconPacks(),
      // Read at each import, so a sanitizer set later still applies.
      svgSanitizer: (svg) => this.#svgSanitizer(svg),
      // Read at each save, for the same reason.
      fileSaver: (file) =>
        this.#fileSaver ? this.#fileSaver(file) : downloadFile(this.ownerDocument, file),
      theme: parseTheme(this.getAttribute('theme')) ?? undefined,
      toolbar: this.#toolbar,
      ui: this.#ui,
    });
    this.#document = undefined;
    this.#editor.on('change', (detail: EditorChangeEvent) => {
      this.#mayRestore = false;
      this.#autosave?.change(detail.document);
      this.dispatchEvent(new CustomEvent('devella-change', { detail }));
    });
    this.#editor.on('themechange', (detail: ThemeChangeEvent) => {
      this.dispatchEvent(new CustomEvent('devella-themechange', { detail }));
    });
    this.#startAutosave();
  }

  disconnectedCallback(): void {
    if (!this.#editor) return;
    const editor = this.#editor;
    this.#editor = null;
    this.#document = editor.getDocument();
    // Destroying sends a change still waiting for its delay, which autosave then queues.
    editor.destroy();
    this.#stopAutosave();
  }

  attributeChangedCallback(name: string, before: string | null, after: string | null): void {
    if (before === after || !this.#editor) return;
    if (name === 'theme') {
      // Removed, or not a theme: back to following the system.
      this.#editor.setTheme(parseTheme(after) ?? 'system');
      return;
    }
    if (name !== 'autosave') return;
    this.#stopAutosave();
    this.#startAutosave();
    // A new key while on the page: keep what is shown and store it under that key.
    this.#autosave?.change(this.#editor.getDocument());
  }

  #startAutosave(): void {
    const key = this.autosave;
    if (key === null || key === '') {
      this.#mayRestore = false;
      return;
    }
    const autosave = new Autosave({
      key,
      storage: storage(),
      load: (document) => {
        if (!this.#editor) throw new Error('The editor is gone');
        this.#editor.load(document);
        return this.#editor.getDocument();
      },
      onRestore: (document) => this.#emit('devella-restore', { key, document }),
      onSave: (document) => this.#emit('devella-save', { key, document }),
      onError: (error, step) => this.#emit('devella-autosave-error', { key, error, step }),
    });
    this.#autosave = autosave;
    if (!this.#mayRestore) return;
    void autosave.restore().then((done) => {
      if (done) this.#mayRestore = false;
    });
  }

  #stopAutosave(): void {
    this.#autosave?.dispose();
    this.#autosave = null;
  }

  #emit<K extends keyof AutosaveEventMap>(type: K, detail: AutosaveEventMap[K]): void {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

/** Registers `<devella-canvas>` unless it is already defined. Does nothing outside a browser. */
export function defineDevellaCanvas(): void {
  if (typeof customElements === 'undefined' || customElements.get(TAG_NAME)) return;
  customElements.define(TAG_NAME, DevellaCanvas);
}

export interface AutosaveDocumentDetail {
  key: string;
  document: Frozen<Document>;
}

export interface AutosaveErrorDetail {
  key: string;
  error: unknown;
  /** `restore`: the stored record could not be read or shown. `save`: a write failed. */
  step: AutosaveStep;
}

interface AutosaveEventMap {
  'devella-restore': AutosaveDocumentDetail;
  'devella-save': AutosaveDocumentDetail;
  'devella-autosave-error': AutosaveErrorDetail;
}

declare global {
  interface HTMLElementTagNameMap {
    'devella-canvas': DevellaCanvas;
  }
  interface HTMLElementEventMap {
    'devella-change': CustomEvent<EditorChangeEvent>;
    /** The theme setting changed, or what `system` resolves to. */
    'devella-themechange': CustomEvent<ThemeChangeEvent>;
    /** A document stored by autosave is now shown. */
    'devella-restore': CustomEvent<AutosaveDocumentDetail>;
    /** Autosave finished writing a document. */
    'devella-save': CustomEvent<AutosaveDocumentDetail>;
    'devella-autosave-error': CustomEvent<AutosaveErrorDetail>;
  }
}
