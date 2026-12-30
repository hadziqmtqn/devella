// `createEditor`: makes the editor's parts (store, canvas, view, selection, typing, tools, keys,
// built-in UI) and wires them together. The API it returns is declared in api.ts; what each part
// does lives in that part's own module.

import type { Editor, EditorOptions } from './api';
import { createArchiveCommands } from './archive/api';
import { createAlignCommands } from './arrange/api';
import { Clipboard } from './clipboard/api';
import { bindClipboardEvents } from './clipboard/events';
import { Connector } from './connect/api';
import { ContextRequests } from './context/requests';
import { createDrawingCommands } from './drawing/api';
import { EditorEvents, type EditorEventType } from './events';
import { editorExportCommands } from './export/api';
import { createFavoriteColorCommands } from './favorites';
import { Finder } from './find/api';
import { FindHighlights } from './find/overlay';
import { onFontsLoaded, registerFonts } from './fonts';
import { createGroupCommands } from './groups/api';
import { createTranslator } from './i18n';
import { mountImages } from './image/mount';
import { Activity } from './input/activity';
import { createViewCommands } from './input/api';
import { InputController } from './input/controller';
import { ControlKeys } from './input/controls';
import { onLeaving } from './input/leaving';
import { visibleWorld } from './input/viewport';
import { bindZoomKeys } from './input/zoom-keys';
import { createInsertCommands } from './insert/api';
import { createInsetCommands, resolveInsets } from './insets';
import { createEditorLibrary } from './library/editor';
import { createLineCommands } from './lines/api';
import { lineDefaults } from './lines/commands';
import { syncLines } from './lines/sync';
import { createEmptyDocument, loadDocument, measureBlock, newId } from './model';
import { centerOf } from './model/geometry';
import { createPageCommands, OpeningView, sheetOrigins } from './pages';
import { mountReading } from './reading';
import { canvasSize, mountCanvas, watchSize } from './render/canvas';
import { FrameLoop } from './render/frames';
import { SceneView } from './render/view';
import { RichTextActions } from './richtext/api';
import { withRules } from './ruled/sync';
import { Elements } from './selection/api';
import { bindEditorKeys } from './selection/editor-keys';
import { elementsById } from './selection/hit';
import { OverlayView, type ToolOverlay } from './selection/overlay';
import { Selection } from './selection/selection';
import { createShapeCommands } from './shapes/api';
import { shapeDefaults } from './shapes/commands';
import { createStickerCommands } from './stickers/api';
import { createDocumentStore } from './store';
import { SettledChanges } from './store/settled';
import { ActiveCell, createActiveCellCommands } from './table/active-cell';
import { createTableCommands } from './table/api';
import { TableGrips } from './table/grips';
import { CoverPeek, isCover } from './tape/peek';
import { createTextCommands } from './text/api';
import { TextEditing } from './text/editing';
import { resetTextLayouts, useCanvasMeasurer } from './text/layout';
import { Typing } from './text/typing';
import { ThemeController } from './theme';
import { Todos } from './todo/api';
import { Toolbox } from './tools';
import { mountUi } from './ui';
import { mountWatermark } from './watermark';

let editors = 0;

/**
 * Mounts an editor into `container`, filling it; the built-in UI is laid over the canvas, so a
 * static container is made `position: relative`. Mounting is the one part of core that needs a
 * DOM; the model, commands and export do not.
 */
export function createEditor(container: HTMLElement, options: EditorOptions = {}): Editor {
  const t = createTranslator({ locale: options.locale, messages: options.messages });
  const doc = container.ownerDocument;
  // Text is measured with Canvas 2D where there is one; v1 lines attach to text by its size.
  useCanvasMeasurer(doc);
  const read = (document: unknown) => loadDocument(document, { measure: measureBlock });
  const store = createDocumentStore(
    options.document === undefined
      ? createEmptyDocument(t('document.untitled'))
      : read(options.document),
    // Ruled text keeps its baseline on its rule; attached lines follow their blocks.
    { normalize: withRules(syncLines) },
  );

  // Before anything is drawn, so text and the watermark ask for fonts the page already knows.
  registerFonts(doc, options.fonts);
  const svg = mountCanvas(container, t('canvas.label'));
  // Before the first drawing, so the desk, automatic ink and the watermark start in the theme.
  const theme = new ThemeController(svg, options.theme);

  const activity = new Activity();
  const leaving = onLeaving(container, () => activity.state.dragging);
  const changes = new SettledChanges(store, options.changeDelay ?? 250, leaving);
  // Picture files load as the canvas first draws them; each one loaded draws its pictures again.
  const pictures = mountImages({
    ...{ store, container, svg, options, size: () => size },
    settled: (listener) => changes.on(listener),
    changed: () => {
      view.imagesChanged();
      redraw(true);
    },
    selection: () => selection.ids,
    select: (ids) => selection.set(ids, store.document),
    commit: () => editing.commit(),
  });

  const library = createEditorLibrary(pictures.images, options, () => t('library.own.defaultName'));

  editors += 1;
  const view = new SceneView(
    svg,
    {
      idPrefix: `dv${editors}-${newId('s').slice(2, 7)}`,
      t,
      interactive: true,
      images: pictures.sources,
    },
    // Detail waits until the view stops panning or zooming, then this draws it.
    () => redraw(true),
  );
  let size = canvasSize(svg);
  view.setSize(size);
  // A document nobody has looked at opens on its first page (pages/opening.ts).
  const opening = new OpeningView(store.document.viewport);
  const open = () => {
    const viewport = opening.sized(store.document, size);
    if (viewport) store.setViewport(viewport);
  };
  open();
  view.update(store.document);
  const selection = new Selection();
  // The selected table's active cell: view state, like the selection.
  const activeCell = new ActiveCell();
  const grips = new TableGrips();
  const overlay = new OverlayView(view.overlay, t);
  const findHighlights = new FindHighlights(view.world, view.overlay);
  let toolOverlay: ToolOverlay = {};
  // Always on (product rule): no option, style or API removes it.
  const watermark = mountWatermark(container, svg, t, resolveInsets(options.ui?.insets));
  watermark.update(store.document, size);

  const events = new EditorEvents(
    {
      change: (listener) => changes.on(listener),
      selectionchange: (listener) => selection.on(listener),
      toolchange: (listener) => tools.on(listener),
      contextmenu: (listener) => context.on(listener),
      activity: (listener) => activity.on(listener),
      textselection: (listener) => richText.events.onSelection(listener),
      linkrequest: (listener) => richText.events.onLink(listener),
      themechange: (listener) => theme.on(listener),
      readingchange: (listener) => reading.mode.on(listener),
      tablecellchange: (listener) => activeCell.on(listener),
      librarychange: (listener) => library.onChange(listener),
      imageproblem: (listener) => pictures.images.problems.on(listener),
    },
    store.document.viewport,
  );
  const win = doc.defaultView;
  const frames = new FrameLoop(win, {
    draw: (scene) => {
      const doc = store.document;
      if (scene) {
        view.update(doc);
        watermark.update(doc, size, reading.mode.pageId);
        editing.position();
      } else {
        view.fill();
      }
      return view.filling;
    },
    drawn: () => {
      const doc = store.document;
      overlay.update({
        ...{ doc, ids: selection.ids, zoom: doc.viewport.zoom, tool: toolOverlay },
        // Hidden while its table is typed in: the textarea is there.
        cell: activeCell.cell?.id === editing.editing ? null : activeCell.cell,
        grips: grips.shown?.id === editing.editing ? null : grips.shown,
      });
      findHighlights.update(finder.highlights, doc.viewport.zoom);
      events.drawn(doc.viewport);
    },
  });
  const redraw = (scene: boolean) => frames.request(scene);
  const finder = new Finder({ store, size: () => size, redraw: () => redraw(false) });

  const unwatchSize = watchSize(svg, () => {
    input.moved();
    size = canvasSize(svg);
    view.setSize(size);
    open();
    reading.mode.refit();
    redraw(true);
  });

  const controls = new ControlKeys();
  const unwatchControls = controls.watch(container);
  const input = new InputController(svg, {
    getViewport: () => store.document.viewport,
    setViewport: (viewport) => store.setViewport(viewport, 'user'),
    dragging: (dragging) => activity.set({ dragging }),
    pressesControl: (event) => controls.takes(event),
  });
  const index = () => {
    // The view indexes on its next frame; a press before then needs today's document.
    const doc = store.document;
    view.index.sync(doc.elements, sheetOrigins(doc));
    return view.index;
  };
  const show = (state: ToolOverlay) => {
    toolOverlay = state;
    redraw(false);
  };

  // A text box or note just made and being typed in: the toolbar shows its tool meanwhile.
  const placing = (id: string): 'text' | 'note' | null => {
    if (!editing.created) return null;
    const type = elementsById(store.document).get(id)?.type;
    return type === 'text' || type === 'note' ? type : null;
  };
  const editing = new TextEditing({
    store,
    t,
    container,
    svg,
    setEditing: (id, part) => {
      view.setEditing(id, part ?? null);
      if (id !== null) activeCell.typing(store.document, id, part);
      activity.set({ typing: id, placing: id === null ? null : placing(id) });
    },
    ended: (id, kept) => {
      if (kept) selection.set([id], store.document);
    },
    // Tab in a shape's or note's label: typing goes on in a new connected block.
    tab: (id, back) => connector.typingTab(id, back),
    follow: (href) => richText.openLink(href),
    selected: () => richText.selected(),
    link: (id) => richText.events.askLink(id),
  });
  const richText = new RichTextActions({
    store,
    selection: () => selection.ids,
    editing,
    size: () => size,
    open: (url) => win?.open(url, '_blank', 'noopener,noreferrer'),
  });
  const todos = new Todos({
    store,
    t,
    selection: () => selection.ids,
    editing: () => editing.editing,
    commit: () => editing.commit(),
    startEdit: (id, target, key) => typing.edit(id, key, undefined, target),
  });
  const typing = new Typing({
    store,
    selection,
    editing,
    todos,
    text: () => tools.defaults.text,
    shape: () => tools.defaults.shape,
    line: () => tools.defaults.line,
  });
  const connector = new Connector({
    store,
    selection,
    commit: () => editing.commit(),
    edit: (id, key) => typing.edit(id, key),
  });

  // Typing in a table ends before its rows or columns change; the active cell follows an insert
  // or a move.
  const tables = createTableCommands(
    store,
    (id) => {
      if (editing.editing === id) editing.commit();
    },
    {
      inserted: (id, axis, at) => activeCell.inserted(store.document, id, axis, at),
      moved: (move) => activeCell.follow(store.document, move),
    },
  );
  const peek = new CoverPeek(view);
  const tools = new Toolbox({
    store,
    selection,
    input,
    t,
    typing,
    todos,
    connector,
    richText,
    index,
    visibleWorld: () => size && visibleWorld(store.document.viewport, size.width, size.height),
    show,
    view,
    peek: (el) => peek.toggle(el),
    activeCell,
    grips,
    tables,
  });
  grips.on(() => redraw(false));
  selection.on(() => {
    activeCell.prune(store.document, selection.ids);
    redraw(false);
  });
  activeCell.on(() => redraw(false));

  const context = new ContextRequests({
    store,
    selection,
    svg,
    index,
    size: () => size,
    cancelGesture: () => input.cancel(),
    commit: () => editing.commit(),
    paused: () => reading.mode.active,
  });

  // Before the editor's keys and the UI's, so its keys come first while reading.
  const reading = mountReading({
    ...{ store, container, svg, input, selection, todos, richText, view, index },
    insets: resolveInsets(options.ui?.insets),
    size: () => size,
    commit: () => editing.commit(),
    selectTool: () => tools.pick('select'),
  });
  // In reading mode a single click peeks under a recall cover, before what is under it is asked.
  reading.targets.add(
    (el) => (isCover(el) ? { cursor: 'pointer', run: () => peek.toggle(el) } : null),
    true,
  );

  const elements = new Elements({ store, selection });
  const clipboard = new Clipboard({
    store,
    selection,
    clipboard: options.clipboard,
    size: () => size,
    commit: () => editing.commit(),
  });
  const clipboardEvents = bindClipboardEvents(container, pictures.paste(clipboard));
  const groups = createGroupCommands({ store, selection });
  const unbindKeys = bindEditorKeys(container, {
    ...{ store, input, controls, selection, elements, clipboard, groups, tools, typing },
    ...{ connector, context },
    clipboardKey: (action) => clipboardEvents.key(action),
    activeCell,
    tables,
    images: pictures.images,
  });

  // Text is measured with the fonts available; when one finishes loading, measure it all again.
  const unwatchFonts = onFontsLoaded(doc, () => {
    resetTextLayouts();
    view.remeasure();
    overlay.clear();
    redraw(true);
  });

  store.on('change', ({ origin }) => {
    selection.prune(store.document);
    activeCell.prune(store.document, selection.ids);
    finder.changed();
    reading.mode.changed();
    peek.prune(store.document);
    redraw(true);
    changes.changed(origin);
  });

  const editor: Editor = {
    ...createPageCommands(store, t),
    ...createFavoriteColorCommands(store),
    ...tables,
    ...createActiveCellCommands(
      activeCell,
      () => store.document,
      (id) => {
        if (selection.ids.length !== 1 || selection.ids[0] !== id) {
          editing.commit();
          selection.set([id], store.document);
        }
      },
    ),
    ...todos.commands,
    ...typing.commands,
    ...elements.commands,
    ...clipboard.commands,
    groupElements: groups.groupElements,
    ungroupElements: groups.ungroupElements,
    ...createAlignCommands({ store, selection }),
    ...createShapeCommands({
      store,
      selection: () => selection.ids,
      keepStyle: (style) => {
        tools.defaults.shape = shapeDefaults(tools.defaults.shape, style);
      },
    }),
    ...connector.commands,
    ...createLineCommands({
      store,
      selection: () => selection.ids,
      keepStyle: (style) => {
        tools.defaults.line = lineDefaults(tools.defaults.line, style);
      },
    }),
    ...createTextCommands({
      store,
      t,
      selection: () => selection.ids,
      editing: () => editing.editing,
      commit: () => editing.commit(),
    }),
    ...richText.commands,
    ...createInsertCommands({
      store,
      t,
      typing,
      todos,
      defaults: () => tools.defaults,
      commit: () => editing.commit(),
    }),
    ...createStickerCommands({
      store,
      selection,
      center: () => {
        const box = size && visibleWorld(store.document.viewport, size.width, size.height);
        return box ? centerOf(box) : { x: 0, y: 0 };
      },
      commit: () => editing.commit(),
      selectTool: () => tools.pick('select'),
    }),
    ...createViewCommands({ store, size: () => size }),
    ...createDrawingCommands({
      store,
      defaults: tools.defaults.drawing,
      selection: () => selection.ids,
    }),
    ...pictures.images.commands,
    ...library.commands,
    ...finder.commands,
    ...theme.commands,
    ...tools.commands(),
    ...reading.mode.commands,
    ...editorExportCommands({
      ...{ store, t, svg, selection, options, size: () => size, editing },
      images: pictures.exportSources,
    }),
    ...createArchiveCommands({
      document: () => store.document,
      files: pictures.archive,
      commit: () => editing.commit(),
      load: (doc) => editor.load(doc),
    }),
    ...createInsetCommands(options.ui?.insets, (insets) => {
      watermark.setInsets(insets);
      ui?.setInsets(insets);
      reading.setInsets(insets);
    }),
    load(document) {
      opening.cancel();
      editing.commit();
      store.load(read(document));
    },
    getDocument() {
      return store.document;
    },
    undo: () => store.undo(),
    redo: () => store.redo(),
    canUndo: () => store.canUndo,
    canRedo: () => store.canRedo,
    focus() {
      svg.focus?.({ preventScroll: true });
    },
    getActivity() {
      return activity.state;
    },
    on(type: EditorEventType, listener: (event: never) => void) {
      return events.on(type, listener);
    },
    destroy() {
      unwatchFonts();
      editing.destroy();
      changes.destroy();
      tools.destroy();
      events.clear();
      richText.events.clear();
      activity.clearListeners();
      selection.clearListeners();
      activeCell.clearListeners();
      frames.cancel();
      unbindKeys();
      unbindZoomKeys();
      clipboardEvents.stop();
      library.destroy();
      pictures.destroy();
      ui?.destroy();
      reading.destroy();
      context.destroy();
      input.destroy();
      unwatchControls();
      unwatchSize();
      theme.destroy();
      store.destroy();
      view.destroy();
      watermark.destroy();
      svg.remove();
    },
  };
  const unbindZoomKeys = bindZoomKeys(container, {
    zoomBy: (factor) => editor.zoomBy(factor),
    zoomTo: (zoom) => editor.zoomTo(zoom),
  });
  const ui = options.toolbar === false ? null : mountUi(container, editor, t, options);
  ui?.onReadingBar(reading.setBar);
  return editor;
}
