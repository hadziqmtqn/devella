import { type FontSource, registerFonts } from './fonts';
import { createTranslator, type TranslatorOptions } from './i18n';
import { InputController } from './input/controller';
import { clampZoom, type Viewport, visibleWorld } from './input/viewport';
import { createEmptyDocument, type Document, loadDocument, newId } from './model';
import { createPageCommands, type PageCommands, sheetOrigins } from './pages';
import { SVG_NS } from './render/svg';
import { SceneView } from './render/view';
import { deleteElements, duplicateElements, moveElements, setLocked } from './selection/commands';
import { bindKeys } from './selection/keys';
import { OverlayView, type ToolOverlay } from './selection/overlay';
import { Selection, type SelectionChangeEvent } from './selection/selection';
import { SelectTool } from './selection/tool';
import { type ChangeOrigin, createDocumentStore, type Draft, type Frozen } from './store';
import { mountUi, type UiOptions } from './ui';
import { mountWatermark } from './watermark';

/** Options for `createEditor`. */
export interface EditorOptions {
  /** A saved document (any schema version this build reads). Without one, an empty document. */
  document?: unknown;
  /** BCP 47 language tag for UI text. Default `en`. */
  locale?: TranslatorOptions['locale'];
  /** Translations for `locale`; keys without one fall back to English. */
  messages?: TranslatorOptions['messages'];
  /** Quiet time (ms) before `change` fires, so a burst of edits is saved once. Default 250. */
  changeDelay?: number;
  /** False hides the whole built-in UI. Default true. */
  toolbar?: boolean;
  /** Hides parts of the built-in UI, for example `{ zoom: false }`. */
  ui?: UiOptions;
  /**
   * Fonts to add, or to use instead of a bundled font with the same name (Patrick Hand, Caveat,
   * Gochi Hand, Kalam, Pacifico), for example `[{ name: 'Caveat', url: '/fonts/caveat.woff2' }]`.
   */
  fonts?: readonly FontSource[];
}

export interface EditorChangeEvent {
  /** Read-only: the document is frozen. Copy it (`structuredClone`) to edit it elsewhere. */
  document: Frozen<Document>;
  /** Origin of the last change in the burst: `user`, `api` (including `load`) or `undo`. */
  origin: ChangeOrigin;
}

/** A mounted editor. Remove it from the page with `destroy()`. */
export interface Editor extends PageCommands {
  /** Replaces the document; validates and migrates it first. Clears undo history. */
  load(document: unknown): void;
  /** The current document, frozen. Save it as JSON. */
  getDocument(): Frozen<Document>;
  undo(): boolean;
  redo(): boolean;
  /** Pan and zoom: `screen = world × zoom + (x, y)`. */
  getViewport(): Frozen<Viewport>;
  /** Pans and zooms (zoom is clamped to 10–400%). Saved with the document; not an undo step. */
  setViewport(viewport: Viewport): void;
  /**
   * The selected element ids. Selection is view state: it is not saved and changing it is not an
   * undo step. Ids that leave the document (undo, delete, load) leave the selection.
   */
  getSelection(): readonly string[];
  /** Selects these elements; ids not in the document are ignored. `[]` clears the selection. */
  setSelection(ids: Iterable<string>): void;
  /**
   * Deletes elements (default: the selection) and the lines attached to them, as one undo step.
   * Locked elements are kept. Returns the ids removed, lines included.
   */
  deleteElements(ids?: Iterable<string>): string[];
  /**
   * Copies elements (default: the selection) a little right and down, and selects the copies.
   * A copied line stays attached only to blocks copied with it. Returns the new ids.
   */
  duplicateElements(ids?: Iterable<string>): string[];
  /** Moves elements (default: the selection) by `dx`, `dy`. Locked elements stay. */
  moveElements(dx: number, dy: number, ids?: Iterable<string>): boolean;
  /** Locks elements (default: the selection): they can be selected but not moved or resized. */
  lockElements(ids?: Iterable<string>): boolean;
  unlockElements(ids?: Iterable<string>): boolean;
  /** Fires after a burst of changes, `changeDelay` ms after the last one. Save from here. */
  on(type: 'change', listener: (event: EditorChangeEvent) => void): () => void;
  /** Fires at most once per frame, when the viewport was drawn at a new pan or zoom. */
  on(type: 'viewport', listener: (viewport: Frozen<Viewport>) => void): () => void;
  /** Fires when the selection changes, at once (not debounced). */
  on(type: 'selectionchange', listener: (event: SelectionChangeEvent) => void): () => void;
  /** Removes the editor. A change still waiting for `changeDelay` fires first. */
  destroy(): void;
}

let editors = 0;

/**
 * Mounts an editor into `container`, filling it; the built-in UI is laid over the canvas, so a
 * static container is made `position: relative`. Mounting is the one part of core that needs a
 * DOM; the model, commands and export do not.
 */
export function createEditor(container: HTMLElement, options: EditorOptions = {}): Editor {
  const t = createTranslator({ locale: options.locale, messages: options.messages });
  const changeDelay = options.changeDelay ?? 250;
  const store = createDocumentStore(
    options.document === undefined
      ? createEmptyDocument(t('document.untitled'))
      : loadDocument(options.document),
  );

  const doc = container.ownerDocument;
  const win = doc.defaultView;
  // Before anything is drawn, so text and the watermark ask for fonts the page already knows.
  registerFonts(doc, options.fonts);
  const svg = doc.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
  svg.setAttribute('class', 'devella-canvas');
  svg.setAttribute('role', 'application');
  svg.setAttribute('aria-label', t('canvas.label'));
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  // Focusable, so the editor's keys stay with it when a page has more than one.
  svg.setAttribute('tabindex', '0');
  svg.style.display = 'block';
  container.append(svg);

  editors += 1;
  const view = new SceneView(svg, { idPrefix: `dv${editors}-${newId('s').slice(2, 7)}` });
  // Culling needs the canvas size; without layout (Node, a detached container) all is drawn.
  const measure = () => {
    if (typeof svg.getBoundingClientRect !== 'function' || !svg.isConnected) return null;
    const { width, height } = svg.getBoundingClientRect();
    return { width, height };
  };
  let size = measure();
  view.setSize(size);
  view.update(store.document);
  const selection = new Selection();
  const overlay = new OverlayView(view.overlay, t);
  let toolOverlay: ToolOverlay = {};
  // Always on: the NOTICE attribution term. No option, style or API removes it.
  const watermark = mountWatermark(container, svg, t);
  watermark.update(store.document);

  // Draw at most once per frame, and only after a change. Background tabs get no frames at all.
  const schedule = (fn: () => void): (() => void) => {
    if (win?.requestAnimationFrame) {
      const id = win.requestAnimationFrame(fn);
      return () => win.cancelAnimationFrame(id);
    }
    const id = setTimeout(fn, 16);
    return () => clearTimeout(id);
  };
  let cancelDraw: (() => void) | null = null;
  // The scene is drawn again only after a document change or a resize; the selection overlay,
  // which is cheap, follows the selection and the tool without touching the scene.
  let sceneDirty = false;
  const viewportListeners = new Set<(viewport: Frozen<Viewport>) => void>();
  let shownViewport = store.document.viewport;
  const draw = () => {
    cancelDraw = null;
    const doc = store.document;
    if (sceneDirty) {
      sceneDirty = false;
      view.update(doc);
      watermark.update(doc);
    }
    overlay.update({ doc, ids: selection.ids, zoom: doc.viewport.zoom, tool: toolOverlay });
    const { viewport } = doc;
    const { x, y, zoom } = shownViewport;
    if (viewport.x === x && viewport.y === y && viewport.zoom === zoom) return;
    shownViewport = viewport;
    for (const listener of [...viewportListeners]) listener(viewport);
  };

  const redraw = (scene: boolean) => {
    if (scene) sceneDirty = true;
    cancelDraw ??= schedule(draw);
  };

  const resize = win?.ResizeObserver
    ? new win.ResizeObserver(() => {
        input.moved();
        size = measure();
        view.setSize(size);
        redraw(true);
      })
    : null;
  resize?.observe(svg);

  const input = new InputController(svg, {
    getViewport: () => store.document.viewport,
    setViewport: (viewport) => store.setViewport(viewport, 'user'),
  });
  input.register(
    new SelectTool({
      store,
      selection,
      index: () => {
        // The view indexes on its next frame; a press before then needs today's document.
        const doc = store.document;
        view.index.sync(doc.elements, sheetOrigins(doc));
        return view.index;
      },
      visibleWorld: () => size && visibleWorld(store.document.viewport, size.width, size.height),
      show: (state) => {
        toolOverlay = state;
        redraw(false);
      },
    }),
  );
  input.setTool('select');
  selection.on(() => redraw(false));

  // One store change per command: one undo step.
  const run = <T>(
    origin: 'user' | 'api',
    command: (draft: Draft) => T,
    fallback: T,
    key?: string,
  ): T => {
    let result = fallback;
    store.change(
      (draft) => {
        result = command(draft);
      },
      { origin, key },
    );
    return result;
  };
  const targets = (ids: Iterable<string> | undefined) => [...(ids ?? selection.ids)];
  const duplicate = (origin: 'user' | 'api', ids: Iterable<string> | undefined) => {
    const copies = run(origin, (draft) => duplicateElements(draft, targets(ids)), []);
    if (copies.length > 0) selection.set(copies, store.document);
    return copies;
  };
  let nudges = 0;
  const unbindKeys = bindKeys(container, {
    busy: () => input.gesturing,
    hasSelection: () => selection.size > 0,
    undo: () => store.undo(),
    redo: () => store.redo(),
    deleteSelection: () => run('user', (draft) => deleteElements(draft, selection.ids), []),
    duplicateSelection: () => duplicate('user', undefined),
    nudge: (dx, dy, repeat) => {
      // Holding an arrow down is one undo step; each new press is another.
      if (!repeat) nudges += 1;
      const ids = selection.ids;
      run('user', (draft) => moveElements(draft, ids, dx, dy), [], `nudge-${nudges}`);
    },
    clearSelection: () => selection.set([], store.document),
  });

  const listeners = new Set<(event: EditorChangeEvent) => void>();
  let pending: ChangeOrigin | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const announce = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (pending === null) return;
    const event = { document: store.document, origin: pending };
    pending = null;
    for (const listener of [...listeners]) listener(event);
  };

  store.on('change', ({ origin }) => {
    selection.prune(store.document);
    redraw(true);
    pending = origin;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(announce, changeDelay);
  });

  const editor: Editor = {
    ...createPageCommands(store, t),
    load(document) {
      store.load(loadDocument(document));
    },
    getDocument() {
      return store.document;
    },
    undo() {
      return store.undo();
    },
    redo() {
      return store.redo();
    },
    getViewport() {
      return store.document.viewport;
    },
    setViewport({ x, y, zoom }) {
      store.setViewport({ x, y, zoom: clampZoom(zoom) });
    },
    getSelection() {
      return selection.ids;
    },
    setSelection(ids) {
      selection.set(ids, store.document);
    },
    deleteElements(ids) {
      return run('api', (draft) => deleteElements(draft, targets(ids)), []);
    },
    duplicateElements(ids) {
      return duplicate('api', ids);
    },
    moveElements(dx, dy, ids) {
      return run('api', (draft) => moveElements(draft, targets(ids), dx, dy).length > 0, false);
    },
    lockElements(ids) {
      return run('api', (draft) => setLocked(draft, targets(ids), true), false);
    },
    unlockElements(ids) {
      return run('api', (draft) => setLocked(draft, targets(ids), false), false);
    },
    on(type: 'change' | 'viewport' | 'selectionchange', listener: (event: never) => void) {
      if (type === 'selectionchange') {
        return selection.on(listener as (event: SelectionChangeEvent) => void);
      }
      const set = (type === 'viewport' ? viewportListeners : listeners) as Set<typeof listener>;
      set.add(listener);
      return () => set.delete(listener);
    },
    destroy() {
      announce();
      listeners.clear();
      viewportListeners.clear();
      selection.clearListeners();
      cancelDraw?.();
      unbindKeys();
      ui?.destroy();
      input.destroy();
      resize?.disconnect();
      store.destroy();
      view.destroy();
      watermark.destroy();
      svg.remove();
    },
  };
  const ui = options.toolbar === false ? null : mountUi(container, editor, t, options.ui);
  return editor;
}
