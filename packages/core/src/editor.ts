// `createEditor`: makes the editor's parts (store, canvas, view, selection, typing, tools, keys,
// built-in UI) and wires them together. The API it returns is declared in api.ts; what each part
// does lives in that part's own module.

import type { Editor, EditorOptions } from './api';
import { createAlignCommands } from './arrange/api';
import { Clipboard } from './clipboard/api';
import { bindClipboardEvents } from './clipboard/events';
import { Connector } from './connect/api';
import { ContextRequests } from './context/requests';
import { createDrawingCommands } from './drawing/api';
import { EditorEvents, type EditorEventType } from './events';
import { createExportCommands } from './export/api';
import { Finder } from './find/api';
import { FindHighlights } from './find/overlay';
import { onFontsLoaded, registerFonts, resolveFonts } from './fonts';
import { createGroupCommands } from './groups/api';
import { createTranslator } from './i18n';
import { Activity } from './input/activity';
import { createViewCommands } from './input/api';
import { InputController } from './input/controller';
import { clampZoom, visibleWorld } from './input/viewport';
import { createInsertCommands } from './insert/api';
import { createLineCommands } from './lines/api';
import { lineDefaults } from './lines/commands';
import { syncLines } from './lines/sync';
import { createEmptyDocument, loadDocument, measureBlock, newId } from './model';
import { createPageCommands, sheetOrigins } from './pages';
import { canvasSize, mountCanvas } from './render/canvas';
import { FrameLoop } from './render/frames';
import { themeTone } from './render/theme';
import { SceneView } from './render/view';
import { RichTextActions } from './richtext/api';
import { withRules } from './ruled/sync';
import { Elements } from './selection/api';
import { bindKeys } from './selection/keys';
import { OverlayView, type ToolOverlay } from './selection/overlay';
import { Selection } from './selection/selection';
import { createShapeCommands } from './shapes/api';
import { shapeDefaults } from './shapes/commands';
import { createDocumentStore } from './store';
import { SettledChanges } from './store/settled';
import { createTableCommands } from './table/api';
import { createTextCommands } from './text/api';
import { TextEditing } from './text/editing';
import { resetTextLayouts, useCanvasMeasurer } from './text/layout';
import { Typing } from './text/typing';
import { Todos } from './todo/api';
import { isToolId, Toolbox, type ToolId, type ToolOptions } from './tools';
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

  editors += 1;
  const view = new SceneView(
    svg,
    { idPrefix: `dv${editors}-${newId('s').slice(2, 7)}`, t, interactive: true },
    // Natural letters stand upright while the view pans or zooms, and turn once it settles.
    () => redraw(true),
  );
  let size = canvasSize(svg);
  view.setSize(size);
  view.update(store.document);
  const selection = new Selection();
  const overlay = new OverlayView(view.overlay, t);
  const findHighlights = new FindHighlights(view.world, view.overlay);
  let toolOverlay: ToolOverlay = {};
  // Always on: the NOTICE attribution term. No option, style or API removes it.
  const watermark = mountWatermark(container, svg, t);
  watermark.update(store.document);

  const activity = new Activity();
  const events = new EditorEvents(
    {
      change: (listener) => changes.on(listener),
      selectionchange: (listener) => selection.on(listener),
      toolchange: (listener) => tools.on(listener),
      contextmenu: (listener) => context.on(listener),
      activity: (listener) => activity.on(listener),
      textselection: (listener) => richText.events.onSelection(listener),
      linkrequest: (listener) => richText.events.onLink(listener),
    },
    store.document.viewport,
  );
  const win = doc.defaultView;
  const frames = new FrameLoop(win, {
    draw: (scene) => {
      const doc = store.document;
      if (scene) {
        view.update(doc);
        watermark.update(doc);
        editing.position();
      } else {
        view.fill();
      }
      return view.filling;
    },
    drawn: () => {
      const doc = store.document;
      overlay.update({ doc, ids: selection.ids, zoom: doc.viewport.zoom, tool: toolOverlay });
      findHighlights.update(finder.highlights, doc.viewport.zoom);
      events.drawn(doc.viewport);
    },
  });
  const redraw = (scene: boolean) => frames.request(scene);
  const finder = new Finder({ store, size: () => size, redraw: () => redraw(false) });

  const resize = win?.ResizeObserver
    ? new win.ResizeObserver(() => {
        input.moved();
        size = canvasSize(svg);
        view.setSize(size);
        redraw(true);
      })
    : null;
  resize?.observe(svg);

  const input = new InputController(svg, {
    getViewport: () => store.document.viewport,
    setViewport: (viewport) => store.setViewport(viewport, 'user'),
    dragging: (dragging) => activity.set({ dragging }),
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

  const editing = new TextEditing({
    store,
    t,
    container,
    svg,
    setEditing: (id, part) => {
      view.setEditing(id, part ?? null);
      activity.set({ typing: id });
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
  });
  selection.on(() => redraw(false));

  const context = new ContextRequests({
    store,
    selection,
    svg,
    index,
    size: () => size,
    cancelGesture: () => input.cancel(),
    commit: () => editing.commit(),
  });

  const elements = new Elements({ store, selection });
  const clipboard = new Clipboard({
    store,
    selection,
    clipboard: options.clipboard,
    size: () => size,
    commit: () => editing.commit(),
  });
  const clipboardEvents = bindClipboardEvents(container, clipboard);
  const groups = createGroupCommands({ store, selection });
  const unbindKeys = bindKeys(container, {
    busy: () => input.gesturing,
    hasSelection: () => selection.size > 0,
    undo: () => store.undo(),
    redo: () => store.redo(),
    deleteSelection: () => elements.deleteSelection(),
    duplicateSelection: () => elements.duplicateSelection(),
    clipboard: (action) => clipboardEvents.key(action),
    group: (action) => groups.run(action, 'user'),
    style: (action) => {
      if (action === 'copy') clipboard.commands.copyStyle();
      else clipboard.commands.pasteStyle();
    },
    nudge: (dx, dy, repeat) => elements.nudge(dx, dy, repeat),
    clearSelection: () => selection.set([], store.document),
    tool: () => tools.tool,
    hasTool: (tool) => isToolId(tool),
    setTool: (tool) => {
      if (isToolId(tool)) tools.pick(tool);
    },
    editSelection: () => selection.size === 1 && typing.edit(selection.ids[0] as string),
    connect: (back) => connector.tab(back),
    contextMenu: () => context.keyboard(),
  });

  // Text is measured with the fonts available; when one finishes loading, measure it all again.
  const unwatchFonts = onFontsLoaded(doc, () => {
    resetTextLayouts();
    view.remeasure();
    overlay.clear();
    redraw(true);
  });

  const changes = new SettledChanges(store, options.changeDelay ?? 250);
  store.on('change', ({ origin }) => {
    selection.prune(store.document);
    finder.changed();
    redraw(true);
    changes.changed(origin);
  });

  const editor: Editor = {
    ...createPageCommands(store, t),
    // Typing in a table ends before its rows or columns change.
    ...createTableCommands(store, (id) => {
      if (editing.editing === id) editing.commit();
    }),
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
    ...createViewCommands({ store, size: () => size }),
    ...createDrawingCommands({
      store,
      defaults: tools.defaults.drawing,
      selection: () => selection.ids,
    }),
    ...finder.commands,
    ...createExportCommands({
      store,
      t,
      selection: () => selection.ids,
      visible: () => size && visibleWorld(store.document.viewport, size.width, size.height),
      theme: () => themeTone(svg) ?? 'light',
      fonts: resolveFonts(options.fonts),
      win,
      clipboard: options.clipboard,
      commit: () => editing.commit(),
      relayout: resetTextLayouts,
    }),
    load(document) {
      editing.commit();
      store.load(read(document));
    },
    getDocument() {
      return store.document;
    },
    undo: () => store.undo(),
    redo: () => store.redo(),
    getViewport: () => store.document.viewport,
    setViewport({ x, y, zoom }) {
      store.setViewport({ x, y, zoom: clampZoom(zoom) });
    },
    getSelection: () => selection.ids,
    setSelection(ids) {
      selection.set(ids, store.document);
    },
    setTool(tool: ToolId, options?: ToolOptions) {
      tools.set(tool, options);
    },
    getTool() {
      return tools.tool;
    },
    getToolOptions(tool: ToolId) {
      return tools.defaults.get(tool) as never; // the overloads say what each tool returns
    },
    hasTool(tool: unknown): tool is ToolId {
      return isToolId(tool);
    },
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
      changes.flush();
      changes.clearListeners();
      tools.clearListeners();
      events.clear();
      richText.events.clear();
      activity.clearListeners();
      selection.clearListeners();
      frames.cancel();
      unbindKeys();
      clipboardEvents.stop();
      ui?.destroy();
      context.destroy();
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
