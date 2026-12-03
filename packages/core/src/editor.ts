import { createTranslator, type TranslatorOptions } from './i18n';
import { InputController } from './input/controller';
import { clampZoom, type Viewport } from './input/viewport';
import { createEmptyDocument, type Document, loadDocument, newId } from './model';
import { createPageCommands, type PageCommands } from './pages';
import { SVG_NS } from './render/svg';
import { SceneView } from './render/view';
import { type ChangeOrigin, createDocumentStore, type Frozen } from './store';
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
  /** Fires after a burst of changes, `changeDelay` ms after the last one. Save from here. */
  on(type: 'change', listener: (event: EditorChangeEvent) => void): () => void;
  /** Fires at most once per frame, when the viewport was drawn at a new pan or zoom. */
  on(type: 'viewport', listener: (viewport: Frozen<Viewport>) => void): () => void;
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
  const svg = doc.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
  svg.setAttribute('class', 'devella-canvas');
  svg.setAttribute('role', 'application');
  svg.setAttribute('aria-label', t('canvas.label'));
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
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
  view.setSize(measure());
  view.update(store.document);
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
  const viewportListeners = new Set<(viewport: Frozen<Viewport>) => void>();
  let shownViewport = store.document.viewport;
  const draw = () => {
    cancelDraw = null;
    view.update(store.document);
    watermark.update(store.document);
    const { viewport } = store.document;
    const { x, y, zoom } = shownViewport;
    if (viewport.x === x && viewport.y === y && viewport.zoom === zoom) return;
    shownViewport = viewport;
    for (const listener of [...viewportListeners]) listener(viewport);
  };

  const resize = win?.ResizeObserver
    ? new win.ResizeObserver(() => {
        input.moved();
        view.setSize(measure());
        cancelDraw ??= schedule(draw);
      })
    : null;
  resize?.observe(svg);

  const input = new InputController(svg, {
    getViewport: () => store.document.viewport,
    setViewport: (viewport) => store.setViewport(viewport, 'user'),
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
    cancelDraw ??= schedule(draw);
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
    on(type: 'change' | 'viewport', listener: (event: never) => void) {
      const set = (type === 'viewport' ? viewportListeners : listeners) as Set<typeof listener>;
      set.add(listener);
      return () => set.delete(listener);
    },
    destroy() {
      announce();
      listeners.clear();
      viewportListeners.clear();
      cancelDraw?.();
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
