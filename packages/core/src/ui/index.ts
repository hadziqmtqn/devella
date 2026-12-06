// The built-in UI. It only uses the public editor API, so it can be turned off (`toolbar: false`),
// hidden part by part (`ui: { … }`) and later moved to its own package.

import type { Editor, EditorOptions } from '../api';
import type { Translate } from '../i18n';
import { BAR_STYLE, mountBubble } from './bubble';
import { MENU_STYLE, mountContextMenu } from './context-menu';
import type { Rect } from './context-menu/placement';
import { isApple } from './context-menu/shortcuts';
import { EXPORT_STYLE, mountExportDialog } from './export-dialog';
import { FIND_STYLE, mountFindBar } from './find-bar';
import { mountFormatBubble } from './format-bubble';
import { UiLayout } from './layout';
import { mountPagesPanel, PAGES_STYLE } from './pages-panel';
import { mountSettingsPanel, SETTINGS_STYLE } from './settings-panel';
import { type ExportRequest, UiState } from './state';
import { browserStorage } from './storage';
import { mountStrip } from './strip';
import { mountTheme, THEME_STYLE } from './theme';
import { mountToolbar, mountTooltips, TOOLBAR_STYLE } from './toolbar';

export {
  EXPORT_EVENT,
  type ExportRequest,
  SETTINGS_EVENT,
  type SettingsRequest,
} from './state';

/** Parts of the built-in UI to show. Each is on unless set to false. */
export interface UiOptions {
  /** The tool toolbar, top centre (bottom on narrow screens). */
  tools?: boolean;
  /** The zoom bar, bottom-left. */
  zoom?: boolean;
  /**
   * The context menu: right click, long press on a touch screen, or Shift + F10. Without it the
   * browser's own menu opens on the canvas.
   */
  contextMenu?: boolean;
  /** The Pages panel (page thumbnails and the outline) and its button, top-left. */
  pages?: boolean;
  /** The find bar, Ctrl/Cmd + F. Without it the browser's own find keeps the key. */
  find?: boolean;
  /** The quick-settings bubble next to the selected blocks. */
  bubble?: boolean;
  /**
   * The format bubble over words selected while typing in a text box or sticky note, with its
   * link box (Ctrl/Cmd + K).
   */
  formatBubble?: boolean;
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
}

// No backdrop blur: it is recomputed every frame while the canvas pans (see the spec, Performa).
const STYLE = `
.devella-ui { position: absolute; inset: 0; pointer-events: none; z-index: 1; }
.devella-ui > * { pointer-events: auto; }
.devella-zoom {
  position: absolute; left: 12px; bottom: 12px; height: 40px; box-sizing: border-box;
  display: flex; align-items: center; padding: 3px; border-radius: 12px;
  background: var(--dv-surface); border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
  color: var(--dv-label); user-select: none; -webkit-user-select: none;
  font: 500 12px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-zoom-label {
  min-width: 50px; height: 34px; display: grid; place-items: center; padding: 0 4px;
  box-sizing: border-box; font-variant-numeric: tabular-nums;
}
`;

export interface MountedUi {
  destroy(): void;
}

/**
 * Puts the built-in UI over the canvas in `container`. Of the editor's options it reads `ui` and
 * whether the host set `theme` (which then wins over the user's stored choice).
 */
export function mountUi(
  container: HTMLElement,
  editor: Editor,
  t: Translate,
  editorOptions: Pick<EditorOptions, 'ui' | 'theme'> = {},
): MountedUi {
  const options = editorOptions.ui ?? {};
  const doc = container.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'devella-ui';
  const style = doc.createElement('style');
  const menu = options.contextMenu !== false;
  const tools = options.tools !== false;
  const pages = options.pages !== false;
  const find = options.find !== false;
  const bubble = options.bubble !== false;
  const strip = options.strip !== false;
  const formatBubble = options.formatBubble !== false;
  const settings = options.settings !== false;
  const exporting = options.export !== false;
  style.textContent =
    THEME_STYLE +
    STYLE +
    (menu ? MENU_STYLE : '') +
    (tools ? TOOLBAR_STYLE : '') +
    (pages ? PAGES_STYLE : '') +
    (find ? FIND_STYLE : '') +
    (bubble || strip || formatBubble || settings ? BAR_STYLE : '') +
    (settings ? SETTINGS_STYLE : '') +
    (exporting ? EXPORT_STYLE : '');
  root.append(style);
  const layout = new UiLayout(root);
  const state = new UiState(container);
  const storage = browserStorage(root);
  const cleanups: (() => void)[] = [
    () => layout.destroy(),
    () => state.clear(),
    mountTheme(root, editor, editorOptions.theme, storage),
  ];

  if (options.zoom !== false) cleanups.push(mountZoom(root, editor, t));
  if (tools) {
    cleanups.push(
      mountToolbar(root, editor, t, (open) => state.setMenuOpen(open)),
      mountTooltips(root),
    );
  }
  if (pages) cleanups.push(mountPagesPanel(root, container, editor, t));
  if (find) cleanups.push(mountFindBar(root, container, editor, t));
  const floating = { editor, t, layout, state };
  if (bubble) cleanups.push(mountBubble(root, floating));
  if (strip) cleanups.push(mountStrip(root, floating));
  if (formatBubble) {
    const nav = doc.defaultView?.navigator;
    const mac = isApple(nav?.platform || nav?.userAgent);
    cleanups.push(mountFormatBubble(root, { ...floating, mac }));
  }
  if (settings) {
    cleanups.push(mountSettingsPanel(root, container, { editor, t, layout }, storage));
  }
  if (exporting) cleanups.push(mountExportDialog(root, container, editor, t));
  if (menu) {
    const openSettings = settings
      ? (from: 'page' | 'canvas', sheet?: string) => state.openSettings(from, sheet)
      : undefined;
    const openExport = exporting
      ? (request: ExportRequest) => state.openExport(request)
      : undefined;
    cleanups.push(
      mountContextMenu(
        root,
        editor,
        t,
        () => watermarkBoxes(container, root),
        openSettings,
        openExport,
      ),
    );
  }

  container.append(root);
  return {
    destroy() {
      for (const cleanup of cleanups.splice(0).reverse()) cleanup();
      root.remove();
    },
  };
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

/** The zoom bar. For now it only shows the zoom; its buttons come with later issues. */
function mountZoom(root: HTMLElement, editor: Editor, t: Translate): () => void {
  const doc = root.ownerDocument;
  const bar = doc.createElement('div');
  bar.className = 'devella-zoom';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', t('zoom.label'));
  const label = doc.createElement('span');
  label.className = 'devella-zoom-label';
  label.setAttribute('data-zoom', '');
  bar.append(label);
  root.append(bar);

  let shown = '';
  const show = (zoom: number) => {
    const text = t('zoom.percent', { percent: Math.round(zoom * 100) });
    if (text === shown) return;
    shown = text;
    label.textContent = text;
  };
  show(editor.getViewport().zoom);
  return editor.on('viewport', (viewport) => show(viewport.zoom));
}
