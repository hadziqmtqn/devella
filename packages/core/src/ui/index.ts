// The built-in UI. It only uses the public editor API, so it can be turned off (`toolbar: false`),
// hidden part by part (`ui: { … }`) and later moved to its own package.

import type { Editor, EditorOptions } from '../api';
import type { Translate } from '../i18n';
import { type ResolvedUiInsets, resolveInsets, type UiInsets } from '../insets';
import { ACTIONS_STYLE, mountActionsBar } from './actions';
import { ARCHIVE_STYLE, archiveActions } from './archive';
import { applyInsets, BOUNDS_STYLE } from './bounds';
import { BRAND_STYLE, mountBrandBar } from './brand';
import { BAR_STYLE, mountBubble } from './bubble';
import { type BottomBar, keepClearOfWatermark } from './clearance';
import { MENU_STYLE, mountContextMenu, type PageMenuOpener } from './context-menu';
import type { Rect } from './context-menu/placement';
import { isApple } from './context-menu/shortcuts';
import { PX_STEPPER_STYLE } from './controls/px-stepper';
import { EXPORT_STYLE, mountExportDialog } from './export-dialog';
import { uiFileSaver } from './file-saver';
import { FIND_STYLE, mountFindBar } from './find-bar';
import { mountFormatBubble } from './format-bubble';
import { showImageProblems } from './image-problems';
import { UiLayout } from './layout';
import { LIBRARY_STYLE, mountLibraryPanel } from './library';
import { mountPageLabels, PAGE_LABEL_STYLE } from './page-labels';
import { mountPagesPanel, PAGES_STYLE } from './pages-panel';
import {
  hideWhileReading,
  mountReading,
  READING_BAR_BOTTOM,
  READING_CHROME_STYLE,
  READING_STYLE,
} from './reading';
import { mountSettingsPanel, SETTINGS_STYLE } from './settings-panel';
import { type ExportRequest, UiState } from './state';
import { mountStickerPicker, STICKER_PICKER_STYLE } from './stickers/picker';
import { StickerShelf } from './stickers/shelf';
import { uiStorage } from './storage';
import { mountStrip } from './strip';
import { mountTheme, THEME_STYLE } from './theme';
import { mountToast, TOAST_STYLE } from './toast';
import { mountToolbar, mountTooltips, TOOLBAR_STYLE } from './toolbar';
import { fitTopBars } from './top-bars';
import { TOUCH_STYLE } from './touch';
import { mountZoom, ZOOM_BAR_BOTTOM, ZOOM_STYLE } from './zoom';

export {
  EXPORT_EVENT,
  type ExportRequest,
  SETTINGS_EVENT,
  type SettingsRequest,
} from './state';

/** Parts of the built-in UI to show (each is on unless set to false), and the room it keeps clear. */
export interface UiOptions {
  /** The tool toolbar, top centre (bottom on narrow screens). */
  tools?: boolean;
  /** Undo and Redo at the end of the toolbar. */
  history?: boolean;
  /**
   * The zoom bar, bottom-left. `'collapsed'` starts it tucked into the left edge as a small tab,
   * for a host with a bar of its own at the bottom (a phone): a press on the tab opens it, and a
   * press outside it tucks it away again.
   */
  zoom?: boolean | 'collapsed';
  /**
   * Reading mode's book button (beside the zoom, or alone in its place without the zoom bar) and
   * its bar of Previous, the page, Next and Done. Without it, `enterReadingMode` still works, and
   * the rest of the built-in UI still hides while reading.
   */
  reading?: boolean;
  /**
   * The context menu: right click, long press on a touch screen, or Shift + F10. Without it the
   * browser's own menu opens on the canvas.
   */
  contextMenu?: boolean;
  /**
   * The Pages panel (page thumbnails and the outline) and its button, top-left, and the page
   * indicator ("2 / 5") above the zoom bar that opens it.
   */
  pages?: boolean;
  /**
   * The Devella wordmark and the document's title in the bar at the top-left, beside the Pages
   * button.
   */
  brand?: boolean;
  /** The More (⋯) menu at the top-right: Keyboard shortcuts and Clear all elements. */
  more?: boolean;
  /** The find bar, Ctrl/Cmd + F. Without it the browser's own find keeps the key. */
  find?: boolean;
  /** The quick-settings bubble next to the selected blocks. */
  bubble?: boolean;
  /**
   * The format bubble over words selected while typing in a text box or sticky note, with its
   * link box (Ctrl/Cmd + K).
   */
  formatBubble?: boolean;
  /**
   * The Library panel (icon packs, logos and the document's pictures), opened from Insert →
   * Library in the toolbar. Packs come from `registerIconPack`. Without it, Insert has no Library
   * item.
   */
  library?: boolean;
  /** The strip of settings under the toolbar for drawing tools. */
  strip?: boolean;
  /**
   * The full settings panel at the right, opened from ⋯, Ctrl/Cmd + \ or the context menu.
   * Without it, ⋯ still fires the `devella-settings` event for the host.
   */
  settings?: boolean;
  /**
   * The Export button (top-right) and the export dialog, also opened by Ctrl/Cmd + Shift + E and
   * the `devella-export` event. Without it, `editor.export()` still works.
   */
  export?: boolean;
  /**
   * Room the built-in UI and the watermark keep clear at the editor's edges, px, for a host bar
   * drawn over the canvas: `{ bottom: 56 }`. Reading mode fits its page in what is left; the canvas
   * still fills the editor. The system's safe areas are added unless `safeArea` is false. Change it
   * later with `setUiInsets`.
   */
  insets?: UiInsets;
}

// No backdrop blur: it is recomputed every frame while the canvas pans (see the spec, Performa).
const STYLE = `
.devella-ui { position: absolute; inset: 0; pointer-events: none; z-index: 1; }
.devella-ui > * { pointer-events: auto; }
`;

export interface MountedUi {
  /** Moves everything placed against an edge in by `insets`. */
  setInsets(insets: ResolvedUiInsets): void;
  /**
   * Calls `listener` with how far reading mode's bar is raised above its usual place (to clear the
   * watermark), px: as it shows, and when that changes. The editor fits the page above it.
   */
  onReadingBarLift(listener: (lift: number) => void): void;
  destroy(): void;
}

/**
 * Puts the built-in UI over the canvas in `container`. Of the editor's options it reads `ui`,
 * whether the host set `theme` (which then wins over the user's stored choice), `preferences`
 * (where what the UI remembers is kept) and `fileSaver` (where the files it makes go).
 */
export function mountUi(
  container: HTMLElement,
  editor: Editor,
  t: Translate,
  editorOptions: Pick<EditorOptions, 'ui' | 'theme' | 'preferences' | 'fileSaver'> = {},
): MountedUi {
  const options = editorOptions.ui ?? {};
  const doc = container.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'devella-ui';
  const style = doc.createElement('style');
  const menu = options.contextMenu !== false;
  const tools = options.tools !== false;
  const pages = options.pages !== false;
  const brand = options.brand !== false;
  const more = options.more !== false;
  const find = options.find !== false;
  const bubble = options.bubble !== false;
  const strip = options.strip !== false;
  const formatBubble = options.formatBubble !== false;
  const settings = options.settings !== false;
  const exporting = options.export !== false;
  const reading = options.reading !== false;
  style.textContent =
    THEME_STYLE +
    STYLE +
    BOUNDS_STYLE +
    ZOOM_STYLE +
    READING_CHROME_STYLE +
    (reading ? READING_STYLE : '') +
    (menu ? MENU_STYLE + ARCHIVE_STYLE : '') +
    (tools ? TOOLBAR_STYLE : '') +
    (pages || brand ? BRAND_STYLE : '') +
    (pages || more || exporting ? ACTIONS_STYLE : '') +
    (pages ? PAGES_STYLE + PAGE_LABEL_STYLE : '') +
    (find ? FIND_STYLE : '') +
    (bubble || strip || formatBubble || settings ? BAR_STYLE : '') +
    (bubble || settings ? PX_STEPPER_STYLE : '') +
    TOAST_STYLE +
    (tools ? STICKER_PICKER_STYLE : '') +
    (tools && options.library !== false ? LIBRARY_STYLE : '') +
    (settings ? SETTINGS_STYLE : '') +
    (exporting ? EXPORT_STYLE : '') +
    TOUCH_STYLE;
  root.append(style);
  applyInsets(root, resolveInsets(options.insets));
  const nav = doc.defaultView?.navigator;
  const mac = isApple(nav?.platform || nav?.userAgent);
  const layout = new UiLayout(root);
  const state = new UiState(container);
  const storage = uiStorage(root, editorOptions.preferences);
  const save = uiFileSaver(root, editorOptions.fileSaver);
  const notify = (text: string) => state.notify(text);
  const cleanups: (() => void)[] = [
    () => layout.destroy(),
    () => state.clear(),
    mountTheme(root, editor, editorOptions.theme, storage),
    hideWhileReading(root, editor),
  ];

  // Page names and Pages panel rows open the page menu, which is mounted last (drawn over all).
  let pageMenu: PageMenuOpener | null = null;
  const openPageMenu: PageMenuOpener | undefined = menu
    ? (sheet, client, source) => pageMenu?.(sheet, client, source)
    : undefined;

  // Page names first, so every bar and panel is drawn over them.
  if (pages) {
    cleanups.push(
      mountPageLabels(root, editor, t, {
        select: (sheet) => {
          if (settings) state.openSettings('page', sheet);
        },
        shown: () => state.shownPage,
        onShown: (listener) => state.onShownPage(listener),
        ...(openPageMenu ? { menu: openPageMenu } : {}),
      }),
    );
  }
  const collapsed = options.zoom === 'collapsed';
  const zoom = options.zoom === false ? null : mountZoom(root, editor, t, { mac, collapsed });
  if (zoom) cleanups.push(zoom.destroy);
  const readingBar = reading
    ? mountReading(root, editor, t, zoom ? zoom.placeReading : null)
    : null;
  if (readingBar) cleanups.push(readingBar.destroy);
  // The user's own stickers, kept in `storage`; placed from the sticker picker.
  const shelf = new StickerShelf(storage);
  const picker = tools ? mountStickerPicker(root, editor, t, shelf) : null;
  if (picker) cleanups.push(picker.destroy);
  const library =
    tools && options.library !== false
      ? mountLibraryPanel(
          root,
          container,
          editor,
          t,
          (listener) => state.onTogglePages(listener),
          storage,
          notify,
        )
      : null;
  if (library) cleanups.push(library.destroy);
  if (tools) {
    cleanups.push(
      mountToolbar(root, editor, t, (open) => state.setMenuOpen(open), {
        mac,
        history: options.history !== false,
        ...(picker ? { stickers: (anchor: HTMLElement) => picker.toggle(anchor) } : {}),
        ...(library ? { library: () => library.toggle() } : {}),
      }),
      mountTooltips(root),
    );
  }
  let topBars: { refit(): void } | null = null;
  const bar =
    pages || brand
      ? mountBrandBar(root, editor, t, {
          named: brand,
          pages,
          changed: () => topBars?.refit(),
        })
      : null;
  if (bar) cleanups.push(() => bar.destroy());
  if (pages) {
    cleanups.push(
      mountPagesPanel(
        root,
        container,
        editor,
        t,
        (listener) => state.onTogglePages(listener),
        bar?.element,
        openPageMenu,
      ),
    );
  }
  const actions =
    pages || more || exporting
      ? mountActionsBar(root, editor, t, {
          page: pages,
          more,
          export: exporting,
          mac,
          notify,
        })
      : null;
  if (actions) cleanups.push(() => actions.destroy());
  if (bar || actions) {
    const fitted = fitTopBars({
      root,
      brand: bar,
      toolbar: root.querySelector?.<HTMLElement>('.devella-toolbar') ?? null,
      actions: actions?.element ?? null,
    });
    topBars = fitted;
    cleanups.push(fitted.stop);
  }
  if (find) cleanups.push(mountFindBar(root, container, editor, t));
  // Whatever parts are shown: pictures can be dropped and pasted without any of them.
  cleanups.push(mountToast(root, state), showImageProblems(editor, t, notify));
  const floating = { editor, t, layout, state };
  if (bubble) cleanups.push(mountBubble(root, floating));
  if (strip) cleanups.push(mountStrip(root, { ...floating, storage }));
  if (formatBubble) cleanups.push(mountFormatBubble(root, { ...floating, mac }));
  if (settings) {
    // Link opens the link box of the bubble over the selection (or of the format bubble).
    const openLink = bubble || formatBubble ? () => state.requestLink() : undefined;
    const onPage = (sheet: string | null) => state.showPage(sheet);
    const host = { editor, t, layout, mac, notify, onPage, ...(openLink ? { openLink } : {}) };
    cleanups.push(mountSettingsPanel(root, container, host, storage));
  }
  if (exporting) {
    const host = { save, notify, place: actions?.place };
    cleanups.push(mountExportDialog(root, container, editor, t, host));
  }
  if (menu) {
    const openSettings = settings
      ? (from: 'page' | 'canvas', sheet?: string) => state.openSettings(from, sheet)
      : undefined;
    const openExport = exporting
      ? (request: ExportRequest) => state.openExport(request)
      : undefined;
    const contextMenu = mountContextMenu(root, editor, t, {
      keepOut: () => watermarkBoxes(container, root),
      ...(openSettings ? { settings: openSettings } : {}),
      ...(openExport ? { exportDialog: openExport } : {}),
      ...(shelf.available
        ? { saveSticker: (ids: readonly string[]) => saveSticker(editor, t, shelf, state, ids) }
        : {}),
      archive: archiveActions(root, container, editor, t, notify, save),
      notify,
    });
    pageMenu = contextMenu.openPage;
    cleanups.push(() => {
      pageMenu = null;
      contextMenu.destroy();
    });
  }

  container.append(root);
  let barLifted: (lift: number) => void = () => {};
  const bottomBars: BottomBar[] = [];
  if (zoom) bottomBars.push({ element: zoom.bar, bottom: ZOOM_BAR_BOTTOM });
  if (readingBar) {
    const { bar: element, reach } = readingBar;
    const onLift = (lift: number) => barLifted(lift);
    bottomBars.push({ element, bottom: READING_BAR_BOTTOM, reach, onLift });
  }
  const clearance = keepClearOfWatermark(root, container, bottomBars);
  cleanups.push(clearance.stop);
  // As the reading bar shows, not a frame later: the page is fitted above it before it is drawn.
  if (readingBar) cleanups.push(editor.on('readingchange', clearance.check));
  return {
    setInsets(insets) {
      applyInsets(root, insets);
      // Insets that move from one edge to the other leave the sizes the observers watch as they were.
      topBars?.refit();
      clearance.check();
      layout.changed();
    },
    onReadingBarLift(listener) {
      barLifted = listener;
    },
    destroy() {
      for (const cleanup of cleanups.splice(0).reverse()) cleanup();
      root.remove();
    },
  };
}

// Save as sticker: the blocks go on the shelf, and a message says whether the browser kept them.
function saveSticker(
  editor: Editor,
  t: Translate,
  shelf: StickerShelf,
  state: UiState,
  ids: readonly string[],
): void {
  const data = editor.saveSticker(ids);
  if (data === null) return;
  state.notify(t(shelf.add(data) ? 'sticker.saved' : 'sticker.notKept'));
}

// The watermark is mounted by the editor over the canvas, bottom-right, above everything, and its
// link takes clicks there. Menus keep clear of it rather than sit under it or cover it.
function watermarkBoxes(container: HTMLElement, root: HTMLElement): Rect[] {
  const origin = root.getBoundingClientRect();
  const boxes: Rect[] = [];
  for (const el of container.querySelectorAll(':scope > [data-devella-watermark]')) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      boxes.push({
        x: r.left - origin.left,
        y: r.top - origin.top,
        width: r.width,
        height: r.height,
      });
    }
  }
  return boxes;
}
