import { type FontSource, registerFonts } from './fonts';
import { createTranslator, type TranslatorOptions } from './i18n';
import { InputController } from './input/controller';
import { clampZoom, type Viewport, visibleWorld } from './input/viewport';
import {
  createEmptyDocument,
  type Document,
  type Element,
  loadDocument,
  measureBlock,
  newId,
} from './model';
import { createPageCommands, type PageCommands, sheetOrigins } from './pages';
import { SVG_NS } from './render/svg';
import { SceneView } from './render/view';
import { deleteElements, duplicateElements, moveElements, setLocked } from './selection/commands';
import { elementsById, originOf } from './selection/hit';
import { bindKeys } from './selection/keys';
import { OverlayView, type ToolOverlay } from './selection/overlay';
import { Selection, type SelectionChangeEvent } from './selection/selection';
import { SelectTool } from './selection/tool';
import {
  DEFAULT_SHAPE,
  newLabel,
  type ShapeChanges,
  type ShapeDefaults,
  type ShapeStyle,
  shapeDefaults,
  updateShapes,
} from './shapes/commands';
import { BOX_SHAPES, isBoxShape, isBoxShapeKind } from './shapes/geometry';
import type { BoxShapeKind } from './shapes/paths';
import { ShapeTool } from './shapes/tool';
import { type ChangeOrigin, createDocumentStore, type Draft, type Frozen } from './store';
import { createTableCommands, type TableCommands } from './table/api';
import { DEFAULT_TABLE, type TableDefaults } from './table/commands';
import { tableCellTarget } from './table/editing';
import { columnDrag, columnUnder } from './table/gestures';
import { tableCellAt } from './table/hit';
import type { CellRef } from './table/layout';
import { TableTool } from './table/tool';
import {
  addTextBlock,
  DEFAULT_NOTE,
  DEFAULT_TEXT,
  type NoteDefaults,
  type TextDefaults,
} from './text/commands';
import { type EditTarget, editKey, editTargetOf, TextEditing } from './text/editing';
import { resetTextLayouts, useCanvasMeasurer } from './text/layout';
import { PlaceTool } from './text/tool';
import { type TodoCommands, Todos } from './todo/api';
import { DEFAULT_TODO, type TodoDefaults } from './todo/commands';
import type { TodoField } from './todo/editing';
import { TodoTool, type TodoToolOptions, todoDefaults } from './todo/tool';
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

/** The tools this build has. */
export type ToolId = 'select' | 'text' | 'note' | BoxShapeKind | 'table' | 'todo';

/** Defaults for new text boxes, as the spec's `setTool('text', { font, fontSize, color })`. */
export interface TextToolOptions {
  /** Font family, for example 'Patrick Hand' (the default) or 'Caveat'. */
  font?: string;
  /** Px. Default 24. */
  fontSize?: number;
  /** Text colour: hex, or 'auto' (the default: dark on paper, light on a dark canvas). */
  color?: string;
  align?: 'left' | 'center' | 'right';
  lineHeight?: number;
}

/** Defaults for new sticky notes. */
export interface NoteToolOptions extends Omit<TextToolOptions, 'color'> {
  /** The note's colour: one of `NOTE_COLORS` (default yellow) or any hex. */
  color?: string;
  /** Text colour, hex or 'auto' (the default). */
  ink?: string;
  /** A push pin instead of tape. */
  pinned?: boolean;
}

/**
 * Defaults for new rectangles, ellipses and diamonds, shared by the three tools: `stroke` (also
 * the label's colour), `fill`, `fillStyle`, `edges`, `strokeStyle` (sloppiness), `strokeDash`,
 * `wobble`, and the label's `font` and `fontSize`.
 */
export type ShapeToolOptions = ShapeStyle;

/** Defaults for new tables. */
export interface TableToolOptions extends TextToolOptions {
  /** Rows, the header row included. Default 3. */
  rows?: number;
  /** Default 3. */
  columns?: number;
  /** A header row. Default true. */
  header?: boolean;
  /** The header row's colour. Default lilac, `#e8e2ff`. */
  headerFill?: string;
  /** Grid colour: hex, or 'auto' (the default: dark on paper, light on a dark canvas). */
  stroke?: string;
  /** Straight lines (`neat`) or slightly hand-drawn ones (`hand`, the default). */
  strokeStyle?: 'neat' | 'hand';
}

export interface ToolChangeEvent {
  tool: ToolId;
}

export interface EditorChangeEvent {
  /** Read-only: the document is frozen. Copy it (`structuredClone`) to edit it elsewhere. */
  document: Frozen<Document>;
  /** Origin of the last change in the burst: `user`, `api` (including `load`) or `undo`. */
  origin: ChangeOrigin;
}

/** A mounted editor. Remove it from the page with `destroy()`. */
export interface Editor extends PageCommands, TableCommands, TodoCommands {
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
  /**
   * Picks a tool: `select`, `text` (a click or drag on the canvas makes a text box), `note` (a
   * sticky note), `rect`, `ellipse` and `diamond` (drag to draw a shape, Shift for a square or
   * circle; a click makes one of the default size), `table` (a 3 × 3 table; typing starts in its
   * first cell) or `todo` (a to-do list; typing starts in its first item). Options set what new
   * blocks look like and are kept for the next time. After placing a block the editor goes back
   * to `select`.
   */
  setTool(tool: 'select'): void;
  setTool(tool: 'text', options?: TextToolOptions): void;
  setTool(tool: 'note', options?: NoteToolOptions): void;
  setTool(tool: BoxShapeKind, options?: ShapeToolOptions): void;
  setTool(tool: 'table', options?: TableToolOptions): void;
  setTool(tool: 'todo', options?: TodoToolOptions): void;
  getTool(): ToolId;
  /**
   * Starts typing into text box, sticky note, shape or to-do list `id` (a rectangle, ellipse or
   * diamond gets its label) and selects it. Esc or a click outside ends it. In a to-do list,
   * `field` is the line: `'title'` or an item's index (default: the last item, or the title when
   * there is none). Returns false when `id` is not an unlocked block with text, or the list has
   * no such line.
   */
  editText(id: string, field?: TodoField): boolean;
  /**
   * Starts typing into the cell at `row`, `col` of table `id` and selects the table. Tab and
   * Shift + Tab move between cells; Tab on the last cell adds a row. Returns false when `id` is
   * not an unlocked table or has no such cell.
   */
  editTableCell(id: string, row: number, col: number): boolean;
  /**
   * Changes the rectangles, ellipses and diamonds among `ids` (default: the selection), as one
   * undo step: their style, or their kind (`shape`), which keeps the label. The style is also
   * kept for new shapes, as the spec's "new shapes use the last fill style". Returns the ids
   * that changed.
   */
  updateShapes(changes: ShapeChanges, ids?: Iterable<string>): string[];
  /** Fires after a burst of changes, `changeDelay` ms after the last one. Save from here. */
  on(type: 'change', listener: (event: EditorChangeEvent) => void): () => void;
  /** Fires at most once per frame, when the viewport was drawn at a new pan or zoom. */
  on(type: 'viewport', listener: (viewport: Frozen<Viewport>) => void): () => void;
  /** Fires when the selection changes, at once (not debounced). */
  on(type: 'selectionchange', listener: (event: SelectionChangeEvent) => void): () => void;
  /** Fires when the tool changes (`setTool`, a key, or back to select after placing a block). */
  on(type: 'toolchange', listener: (event: ToolChangeEvent) => void): () => void;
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
  const doc = container.ownerDocument;
  // Text is measured with Canvas 2D where there is one; v1 lines attach to text by its size.
  useCanvasMeasurer(doc);
  const read = (document: unknown) => loadDocument(document, { measure: measureBlock });
  const store = createDocumentStore(
    options.document === undefined
      ? createEmptyDocument(t('document.untitled'))
      : read(options.document),
  );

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
  const view = new SceneView(svg, {
    idPrefix: `dv${editors}-${newId('s').slice(2, 7)}`,
    t,
    interactive: true,
  });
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
      editing.position();
    } else {
      view.fill();
    }
    // A pan step puts its off-screen elements in over a few frames, not all in one.
    if (view.filling) cancelDraw = schedule(draw);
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
  const index = () => {
    // The view indexes on its next frame; a press before then needs today's document.
    const doc = store.document;
    view.index.sync(doc.elements, sheetOrigins(doc));
    return view.index;
  };
  // Column border drags on the one selected table.
  const tableHost = { store, selection: () => selection.ids };
  const show = (state: ToolOverlay) => {
    toolOverlay = state;
    redraw(false);
  };

  const editing = new TextEditing({
    store,
    t,
    container,
    svg,
    setEditing: (id, part) => view.setEditing(id, part ?? null),
    ended: (id, kept) => {
      if (kept) selection.set([id], store.document);
    },
  });
  const defaults: {
    text: TextDefaults;
    note: NoteDefaults;
    shape: ShapeDefaults;
    table: TableDefaults;
    todo: TodoDefaults;
  } = {
    text: DEFAULT_TEXT,
    note: DEFAULT_NOTE,
    shape: DEFAULT_SHAPE,
    table: DEFAULT_TABLE,
    todo: DEFAULT_TODO,
  };
  // Starts typing into a block, selected (a table: into `cell`, default its first; any block:
  // into `target`, one part of it); `key` when it was just made under that undo key. A to-do list
  // picks its line (`Todos.edit`).
  const edit = (id: string, key?: string, cell?: CellRef, target?: EditTarget): boolean => {
    const el = elementsById(store.document).get(id);
    if (!el || el.locked || !editTargetOf(el)) return false;
    if (el.type === 'todo' && !target) return todos.edit(id, undefined, key);
    // Another block's edit ends first (and selects that block), then this one is selected.
    if (editing.editing !== id) editing.commit();
    selection.set([id], store.document);
    // A shape without a label gets one, in the style new labels have, with the first keystroke.
    const style = defaults.shape;
    const prepare =
      isBoxShape(el) && !el.label
        ? (draft: Element) => {
            if (draft.type === 'shape' && !draft.label) draft.label = newLabel(draft, style);
          }
        : undefined;
    const part = target ?? (cell && el.type === 'table' ? tableCellTarget(cell) : undefined);
    return editing.start(id, { key, prepare, target: part });
  };
  const todos = new Todos({
    store,
    t,
    selection: () => selection.ids,
    editing: () => editing.editing,
    commit: () => editing.commit(),
    startEdit: (id, target, key) => edit(id, key, undefined, target),
  });

  const toolListeners = new Set<(event: ToolChangeEvent) => void>();
  const pickTool = (tool: ToolId) => {
    if (input.tool === tool) return;
    input.setTool(tool);
    const event = { tool };
    for (const listener of [...toolListeners]) listener(event);
  };

  input.register(
    new SelectTool({
      store,
      selection,
      index,
      visibleWorld: () => size && visibleWorld(store.document.viewport, size.width, size.height),
      show,
      doubleClick: (pointer, el) => {
        if (el) {
          if (el.type === 'todo') {
            todos.edit(el.id, todos.lineAt(el, pointer.world));
            return;
          }
          const doc = store.document;
          const cell =
            el.type === 'table' ? tableCellAt(el, originOf(doc, el), pointer.world) : null;
          edit(el.id, undefined, cell ?? undefined);
          return;
        }
        // On empty paper or canvas: a new text box there.
        const key = editKey();
        let id = '';
        store.change(
          (draft) => {
            id = addTextBlock(draft, { point: pointer.world }, defaults.text);
          },
          { origin: 'user', key },
        );
        edit(id, key);
      },
      // A selected table's column border: drag it to change the column's width.
      press: (pointer) => columnDrag(tableHost, pointer),
      pressCursor: (pointer) => (columnUnder(tableHost, pointer) ? 'col-resize' : null),
      // A to-do's checkbox or "+ Add task": a press acts at once.
      action: (pointer, el) => (el.type === 'todo' ? todos.action(el, pointer.world) : null),
    }),
  );
  for (const kind of ['text', 'note'] as const) {
    input.register(
      new PlaceTool(kind, {
        store,
        index,
        show,
        text: () => defaults.text,
        note: () => defaults.note,
        editKey,
        edit,
        placed: () => pickTool('select'),
      }),
    );
  }
  for (const kind of BOX_SHAPES) {
    input.register(
      new ShapeTool(kind, {
        store,
        defaults: () => defaults.shape,
        made: (id) => {
          selection.set([id], store.document);
          pickTool('select');
        },
      }),
    );
  }
  input.register(
    new TableTool({
      store,
      show,
      defaults: () => defaults.table,
      editKey,
      edit: (id, key, cell) => edit(id, key, cell),
      placed: () => pickTool('select'),
    }),
  );
  input.register(
    new TodoTool({
      store,
      show,
      defaults: () => defaults.todo,
      title: () => t('todo.title'),
      editKey,
      editItem: (id, index, key) => todos.edit(id, index, key),
      placed: () => pickTool('select'),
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
    tool: () => input.tool ?? 'select',
    setTool: (tool) => pickTool(tool),
    editSelection: () => selection.size === 1 && edit(selection.ids[0] as string),
  });

  // Text is measured with the fonts available; when one finishes loading, measure it all again.
  const fonts = (doc as globalThis.Document | undefined)?.fonts;
  let destroyed = false;
  const remeasure = () => {
    if (destroyed) return;
    resetTextLayouts();
    view.remeasure();
    overlay.clear();
    redraw(true);
  };
  // Once per wave of loading, when it is over. WebKit fires `loading` but never `loadingdone` for
  // FontFace objects, so `ready` is what tells; `loadingdone` comes before `ready` settles.
  let waiting = false;
  const afterLoading = () => {
    if (waiting || !fonts?.ready) return;
    waiting = true;
    fonts.ready.then(
      () => {
        waiting = false;
        remeasure();
      },
      () => {
        waiting = false;
      },
    );
  };
  fonts?.addEventListener?.('loading', afterLoading);
  fonts?.addEventListener?.('loadingdone', afterLoading);
  if (fonts?.status === 'loading') afterLoading();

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
    // Typing in a table ends before its rows or columns change.
    ...createTableCommands(store, (id) => {
      if (editing.editing === id) editing.commit();
    }),
    ...todos.commands,
    load(document) {
      editing.commit();
      store.load(read(document));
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
    setTool(
      tool: ToolId,
      options?:
        | TextToolOptions
        | NoteToolOptions
        | ShapeToolOptions
        | TableToolOptions
        | TodoToolOptions,
    ) {
      const shape = isBoxShapeKind(tool);
      const known = ['select', 'text', 'note', 'table', 'todo'];
      if (!known.includes(tool) && !shape) {
        throw new Error(`Unknown tool: ${String(tool)}`);
      }
      if (tool === 'todo' && options) defaults.todo = todoDefaults(defaults.todo, options);
      if (tool === 'text' && options) defaults.text = textDefaults(defaults.text, options);
      if (tool === 'note' && options) {
        defaults.note = noteDefaults(defaults.note, options as NoteToolOptions);
      }
      if (shape && options) defaults.shape = shapeDefaults(defaults.shape, options as ShapeStyle);
      if (tool === 'table' && options) {
        defaults.table = tableDefaults(defaults.table, options as TableToolOptions);
      }
      pickTool(tool);
    },
    getTool() {
      return (input.tool ?? 'select') as ToolId;
    },
    editText(id, field) {
      const el = elementsById(store.document).get(id);
      if (el?.type === 'todo') return todos.edit(id, field);
      return el?.type !== 'table' && edit(id);
    },
    editTableCell(id, row, col) {
      return (
        elementsById(store.document).get(id)?.type === 'table' && edit(id, undefined, { row, col })
      );
    },
    updateShapes(changes, ids) {
      const { shape: _kind, ...style } = changes ?? {};
      defaults.shape = shapeDefaults(defaults.shape, style);
      return run('api', (draft) => updateShapes(draft, targets(ids), changes ?? {}), []);
    },
    on(
      type: 'change' | 'viewport' | 'selectionchange' | 'toolchange',
      listener: (event: never) => void,
    ) {
      if (type === 'selectionchange') {
        return selection.on(listener as (event: SelectionChangeEvent) => void);
      }
      if (type === 'toolchange') {
        const fn = listener as (event: ToolChangeEvent) => void;
        toolListeners.add(fn);
        return () => toolListeners.delete(fn);
      }
      const set = (type === 'viewport' ? viewportListeners : listeners) as Set<typeof listener>;
      set.add(listener);
      return () => set.delete(listener);
    },
    destroy() {
      destroyed = true;
      editing.destroy();
      fonts?.removeEventListener?.('loading', afterLoading);
      fonts?.removeEventListener?.('loadingdone', afterLoading);
      announce();
      listeners.clear();
      toolListeners.clear();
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

// Options from `setTool` merged into what new blocks look like; values of the wrong type are
// ignored, so a bad option can't make a document that fails to load.
function styleFrom(base: TextDefaults['style'], o: TextToolOptions): TextDefaults['style'] {
  const style = { ...base };
  if (typeof o.font === 'string' && o.font) style.font = o.font;
  if (positive(o.fontSize)) style.fontSize = o.fontSize;
  if (typeof o.color === 'string' && o.color) style.color = o.color;
  if (o.align === 'left' || o.align === 'center' || o.align === 'right') style.align = o.align;
  if (positive(o.lineHeight)) style.lineHeight = o.lineHeight;
  return style;
}

function textDefaults(base: TextDefaults, o: TextToolOptions): TextDefaults {
  return { style: styleFrom(base.style, o) };
}

function noteDefaults(base: NoteDefaults, o: NoteToolOptions): NoteDefaults {
  const { color, ink, pinned, ...text } = o;
  return {
    style: styleFrom(base.style, { ...text, color: ink }),
    color: typeof color === 'string' && color ? color : base.color,
    pinned: typeof pinned === 'boolean' ? pinned : base.pinned,
  };
}

function tableDefaults(base: TableDefaults, o: TableToolOptions): TableDefaults {
  const { rows, columns, header, headerFill, stroke, strokeStyle, ...text } = o;
  const count = (n: unknown, fallback: number) =>
    positive(n) && Number.isInteger(n) && n <= 100 ? n : fallback;
  const colour = (c: unknown, fallback: string) => (typeof c === 'string' && c ? c : fallback);
  return {
    style: styleFrom(base.style, text),
    rows: count(rows, base.rows),
    columns: count(columns, base.columns),
    header: typeof header === 'boolean' ? header : base.header,
    headerFill: colour(headerFill, base.headerFill),
    stroke: colour(stroke, base.stroke),
    strokeStyle: strokeStyle === 'neat' || strokeStyle === 'hand' ? strokeStyle : base.strokeStyle,
  };
}

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
