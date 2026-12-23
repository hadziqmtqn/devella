// The context menu on screen: built from the registry where the editor asks for it, and used with
// the mouse, touch or keyboard. Arrows move, Enter or Space runs, Right and Left open and close
// submenus, Esc closes; a click outside, the wheel, a pan or zoom, or a scroll closes it too.

import type { Editor } from '../../api';
import type { ContextMenuEvent } from '../../context/target';
import type { Translate } from '../../i18n';
import type { Viewport } from '../../input/viewport';
import type { Element } from '../../model';
import type { Frozen } from '../../store';
import type { ArchiveActions } from '../archive';
import { type Bounds, readBounds } from '../bounds';
import type { ExportRequest } from '../state';
import { menuKey } from './keys';
import { isItem, type MenuContext, type MenuEntry } from './model';
import { first } from './navigation';
import { keepClear, placeMenu, placeSubmenu, type Rect } from './placement';
import type { MenuRegistry } from './registry';
import { renderMenu } from './render';

/** Hover time before a submenu opens, ms. */
const OPEN_DELAY = 90;
/** Hover time on another item before an open submenu closes, ms. */
const CLOSE_DELAY = 200;
/**
 * Px the pointer moves, with the button still held from the press that opened the menu, before
 * letting go over an item runs it (press, drag, release, as macOS menus).
 */
const DRAG_PX = 6;

interface Level {
  el: HTMLElement;
  rows: HTMLElement[];
  entries: MenuEntry[];
  active: number;
  /** Index of the item in the level above that opened this one; -1 for the menu itself. */
  parent: number;
}

export interface MenuHost {
  readonly editor: Editor;
  readonly t: Translate;
  /** Shortcuts as on a Mac (⌘D) or elsewhere (Ctrl+D). */
  readonly mac: boolean;
  readonly registry: MenuRegistry;
  /** What the menu is laid out in: it covers the canvas, with the same top-left corner. */
  readonly root: HTMLElement;
  /** Opens the field that renames page `id`, at point `at` of `root`. */
  rename(id: string, at: { x: number; y: number }): void;
  /** Boxes of `root` a menu must keep clear of (the watermark), measured when a menu opens. */
  keepOut?(): Rect[];
  /** Opens the settings panel for a page or the canvas; absent without the panel. */
  settings?(from: 'page' | 'canvas', sheet?: string): void;
  /** Opens the export dialog on a scope; absent without the dialog. */
  exportDialog?(request: ExportRequest): void;
  /** Keeps blocks `ids` as one of the user's own stickers; absent without a sticker shelf. */
  saveSticker?(ids: readonly string[]): void;
  /** Saves the document as a `.devella` file, or opens one; absent in a host without downloads. */
  archive?: ArchiveActions;
  /** Shows a short message (the toast); absent without one. */
  notify?(text: string): void;
}

export class ContextMenu {
  readonly #host: MenuHost;
  #levels: Level[] = [];
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** While open: listeners to take off when it closes. */
  #off: (() => void)[] = [];
  // The press that opened the menu may still be held (macOS opens it on the press).
  #held: { x: number; y: number; dragged: boolean } | null = null;
  // The item a press inside the menu started on.
  #pressed: { level: Level; index: number } | null = null;

  constructor(host: MenuHost) {
    this.#host = host;
  }

  get isOpen(): boolean {
    return this.#levels.length > 0;
  }

  /** Opens the menu for `event`; a menu already open closes first. Does nothing with no items. */
  open(event: ContextMenuEvent): void {
    this.close(false);
    const entries = this.#host.registry.build(this.#context(event));
    if (!entries.some(isItem)) return;
    const level = this.#push(entries, -1);
    const bounds = this.#bounds();
    const { width, height } = level.el.getBoundingClientRect();
    const placed = placeMenu(event.screen, { width, height }, bounds);
    const at = this.#clear({ ...placed, width, height }, bounds);
    level.el.style.left = `${at.x}px`;
    level.el.style.top = `${at.y}px`;
    this.#held = event.source === 'pointer' ? { ...event.screen, dragged: false } : null;
    this.#listen();
    if (event.source === 'keyboard') this.#activate(level, first(entries), true);
    else level.el.focus({ preventScroll: true });
  }

  /** Closes the menu; `refocus` puts keyboard focus back on the canvas. */
  close(refocus = true): void {
    if (this.#levels.length === 0) return;
    const levels = this.#levels;
    this.#levels = [];
    clearTimeout(this.#timer);
    this.#held = null;
    this.#pressed = null;
    for (const off of this.#off.splice(0)) off();
    // Focus leaves the menu before it goes, so no blur fires on a removed element.
    if (refocus) this.#host.editor.focus();
    for (const level of levels) level.el.remove();
  }

  destroy(): void {
    this.close(false);
  }

  #context(event: ContextMenuEvent): MenuContext {
    const { editor, t } = this.#host;
    const doc = editor.getDocument();
    const target = event.target;
    const ids = new Set(target.kind === 'selection' ? target.ids : []);
    const elements = doc.elements.filter((el) => ids.has(el.id));
    const element =
      target.kind === 'selection'
        ? (doc.elements.find((el) => el.id === target.element) as Frozen<Element> | undefined)
        : undefined;
    const sheet =
      target.kind === 'page' ? doc.sheets.find((s) => s.id === target.sheet) : undefined;
    return {
      editor,
      t,
      event,
      doc,
      elements,
      element: element ?? null,
      sheet: sheet ?? null,
      rename: (id) => this.#host.rename(id, event.screen),
      ...(this.#host.settings ? { settings: this.#host.settings } : {}),
      ...(this.#host.exportDialog ? { exportDialog: this.#host.exportDialog } : {}),
      ...(this.#host.saveSticker ? { saveSticker: this.#host.saveSticker } : {}),
      ...(this.#host.archive ? { archive: this.#host.archive } : {}),
      ...(this.#host.notify ? { notify: this.#host.notify } : {}),
      mac: this.#host.mac,
    };
  }

  // Adds a menu level for `entries`, opened from item `parent` of the level above.
  #push(entries: MenuEntry[], parent: number): Level {
    const { root, t, mac } = this.#host;
    const above = this.#levels[this.#levels.length - 1];
    const labelledBy = parent >= 0 ? above?.rows[parent]?.id : undefined;
    const { el, rows } = renderMenu(root.ownerDocument, entries, {
      t,
      mac,
      label: t('menu.label'),
      labelledBy,
    });
    const level: Level = { el, rows, entries, active: -1, parent };
    el.addEventListener('keydown', (e) => this.#key(level, e));
    el.addEventListener('pointermove', (e) => this.#hover(level, e));
    el.addEventListener('pointerenter', () => {
      // Back on a submenu that was about to close.
      if (this.#levels.indexOf(level) > 0) clearTimeout(this.#timer);
    });
    el.addEventListener('pointerleave', () => this.#leave(level));
    el.addEventListener('pointerdown', (e) => this.#down(level, e));
    el.addEventListener('pointerup', (e) => this.#up(level, e));
    el.addEventListener('click', (e) => this.#click(level, e));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    root.append(el);
    this.#levels.push(level);
    return level;
  }

  // While open: what closes the menu from outside.
  #listen(): void {
    const { editor, root } = this.#host;
    const doc = root.ownerDocument;
    const win = doc.defaultView;
    const on = (target: EventTarget | null | undefined, type: string, fn: (e: Event) => void) => {
      if (!target) return;
      const options = { capture: true, passive: true };
      target.addEventListener(type, fn, options);
      this.#off.push(() => target.removeEventListener(type, fn, options));
    };
    on(doc, 'pointerdown', (e) => {
      if (!this.#inside(e)) this.close(false);
    });
    on(doc, 'wheel', (e) => {
      if (!this.#inside(e)) this.close(false);
    });
    on(doc, 'scroll', (e) => {
      if (!this.#inside(e)) this.close(false);
    });
    on(win, 'resize', () => this.close(false));
    // The window losing focus; element blurs pass by too in the capture phase.
    on(win, 'blur', (e) => {
      if (e.target === win) this.close(false);
    });
    const shown: Frozen<Viewport> = editor.getViewport();
    this.#off.push(
      editor.on('viewport', (viewport) => {
        if (viewport.x !== shown.x || viewport.y !== shown.y || viewport.zoom !== shown.zoom) {
          this.close(false);
        }
      }),
      editor.on('selectionchange', () => this.close(false)),
    );
  }

  #inside(event: Event): boolean {
    const path = event.composedPath?.() ?? [];
    return this.#levels.some((level) => path.includes(level.el));
  }

  #bounds(): Bounds {
    return readBounds(this.#host.root);
  }

  // Where a menu placed at `rect` goes so that it keeps clear of the host's keep-out boxes.
  #clear(rect: Rect, bounds: Bounds): { x: number; y: number } {
    return keepClear(rect, this.#host.keepOut?.() ?? [], bounds.insets);
  }

  // Highlights item `index` of `level` (-1: none); `focus` moves keyboard focus to it.
  #activate(level: Level, index: number, focus: boolean): void {
    if (level.active !== index) {
      level.rows[level.active]?.removeAttribute('data-active');
      level.active = index;
      level.rows[index]?.setAttribute('data-active', '');
    }
    const row = level.rows[index];
    if (focus && row) row.focus({ preventScroll: true });
    else if (focus) level.el.focus({ preventScroll: true });
  }

  // Runs item `index` of `level`, or opens its submenu.
  #choose(level: Level, index: number, keyboard: boolean): void {
    const entry = level.entries[index];
    if (!isItem(entry) || entry.disabled) return;
    if (entry.submenu) {
      this.#openSub(level, index, keyboard);
      return;
    }
    // Focus goes back to the canvas first: an item that starts typing takes it from there.
    this.close(true);
    entry.run?.();
  }

  #openSub(level: Level, index: number, focusFirst: boolean): void {
    clearTimeout(this.#timer);
    const depth = this.#levels.indexOf(level);
    const open = this.#levels[depth + 1];
    if (open?.parent === index) {
      if (focusFirst) this.#activate(open, first(open.entries), true);
      return;
    }
    this.#closeFrom(depth + 1);
    const entry = level.entries[index];
    if (!isItem(entry) || !entry.submenu || entry.disabled) return;
    const sub = this.#push(entry.submenu, index);
    const row = level.rows[index] as HTMLElement;
    row.setAttribute('aria-expanded', 'true');
    const origin = this.#host.root.getBoundingClientRect();
    const rel = (r: DOMRect): Rect => ({
      x: r.left - origin.left,
      y: r.top - origin.top,
      width: r.width,
      height: r.height,
    });
    const { width, height } = sub.el.getBoundingClientRect();
    const bounds = this.#bounds();
    const placed = placeSubmenu(
      rel(level.el.getBoundingClientRect()),
      rel(row.getBoundingClientRect()),
      { width, height },
      bounds,
    );
    const at = this.#clear({ ...placed, width, height }, bounds);
    sub.el.style.left = `${at.x}px`;
    sub.el.style.top = `${at.y}px`;
    if (focusFirst) this.#activate(sub, first(sub.entries), true);
  }

  // Closes the menu levels from `depth` down.
  #closeFrom(depth: number): void {
    if (depth <= 0 || depth >= this.#levels.length) return;
    for (const level of this.#levels.splice(depth)) level.el.remove();
    const parent = this.#levels[depth - 1] as Level;
    for (const row of parent.rows) {
      if (row.getAttribute('aria-expanded') === 'true') row.setAttribute('aria-expanded', 'false');
    }
  }

  #key(level: Level, event: KeyboardEvent): void {
    // The editor's own shortcuts wait while the menu is open.
    event.stopPropagation();
    const depth = this.#levels.indexOf(level);
    if (depth < 0) return;
    const action = menuKey(event, level.entries, level.active, depth);
    // Keys the menu does not use do nothing, but space and letters do not scroll the page.
    if (event.key.length === 1 || action) event.preventDefault();
    if (!action) return;
    if (action.type === 'move') this.#activate(level, action.index, true);
    else if (action.type === 'open') this.#openSub(level, level.active, true);
    else if (action.type === 'back') this.#back(depth);
    else if (action.type === 'choose') this.#choose(level, level.active, true);
    else this.close(true);
  }

  // Closes the submenu at `depth` and goes back to the item that opened it.
  #back(depth: number): void {
    const level = this.#levels[depth] as Level;
    const parent = this.#levels[depth - 1] as Level;
    this.#activate(parent, level.parent, true);
    this.#closeFrom(depth);
  }

  #rowAt(level: Level, event: Event): number {
    const path = event.composedPath?.() ?? [];
    return level.rows.findIndex((row) => path.includes(row));
  }

  #hover(level: Level, event: PointerEvent): void {
    const held = this.#held;
    if (held && !held.dragged) {
      const origin = this.#host.root.getBoundingClientRect();
      const x = event.clientX - origin.left;
      const y = event.clientY - origin.top;
      held.dragged = Math.hypot(x - held.x, y - held.y) > DRAG_PX;
    }
    if (event.pointerType === 'touch') return;
    const index = this.#rowAt(level, event);
    const entry = level.entries[index];
    if (index < 0 || !isItem(entry) || index === level.active) return;
    if (entry.disabled) {
      this.#activate(level, -1, false);
      return;
    }
    this.#activate(level, index, true);
    const depth = this.#levels.indexOf(level);
    const open = this.#levels[depth + 1];
    clearTimeout(this.#timer);
    if (entry.submenu) {
      if (open?.parent !== index) {
        this.#timer = setTimeout(() => this.#openSub(level, index, false), OPEN_DELAY);
      }
    } else if (open) {
      this.#timer = setTimeout(() => this.#closeFrom(depth + 1), CLOSE_DELAY);
    }
  }

  #leave(level: Level): void {
    const depth = this.#levels.indexOf(level);
    // An item whose submenu is open stays highlighted.
    if (depth >= 0 && !this.#levels[depth + 1]) this.#activate(level, -1, false);
  }

  #down(level: Level, event: PointerEvent): void {
    // Focus stays in the menu and no text is selected.
    event.preventDefault();
    this.#held = null;
    this.#pressed = { level, index: this.#rowAt(level, event) };
  }

  #up(level: Level, event: PointerEvent): void {
    const index = this.#rowAt(level, event);
    const pressed = this.#pressed;
    const held = this.#held;
    this.#pressed = null;
    this.#held = null;
    if (index < 0) return;
    const sameItem = pressed?.level === level && pressed.index === index;
    // Released after dragging from the press that opened the menu.
    const dragged = !pressed && held?.dragged === true;
    if (sameItem || dragged) this.#choose(level, index, event.pointerType !== 'mouse');
  }

  #click(level: Level, event: MouseEvent): void {
    // A click with no press before it (assistive technology): run the item.
    if (!this.#levels.includes(level) || event.detail !== 0) return;
    const index = this.#rowAt(level, event);
    if (index >= 0) this.#choose(level, index, true);
  }
}
