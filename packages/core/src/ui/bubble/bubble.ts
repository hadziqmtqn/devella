// The quick-settings bubble: the most used settings of the selected blocks, next to them (spec,
// "Bubble menu, strip alat, dan panel"). It is placed again after every frame the editor draws, so
// it follows the canvas while it pans, and hides while typing, dragging, while a toolbar menu is
// open, while the find bar is open (it would cover the hit being shown), and when the selection
// is off screen. Beside an open Pages panel, never over it. Reading mode hides it too.
// Only the public editor API is used.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { Element } from '../../model';
import type { Frozen } from '../../store';
import type { UiLayout } from '../layout';
import type { UiState } from '../state';
import { type BubbleAnchor, keepAnchor } from './anchor';
import { QuickBar } from './bar';
import { bubbleEntries } from './contents';
import { EDGE, placeBubble } from './place';

export interface BubbleHost {
  readonly editor: Editor;
  readonly t: Translate;
  readonly layout: UiLayout;
  readonly state: UiState;
}

/** Room kept under a toolbar at the top, or from the top edge when it is at the bottom, px. */
const TOOLBAR_ROOM = 8;
const TOP_ROOM = 64;

export class Bubble {
  readonly #host: BubbleHost;
  readonly #bar: QuickBar;
  readonly #offs: (() => void)[] = [];
  /** The selection the bar was built for: its document and ids. */
  #doc: unknown = null;
  /** The theme it was built in: fill swatches show dark tones on a dark desk. */
  #theme: string | null = null;
  #ids: readonly string[] = [];
  /** The favourite colours it was built with: colour chips list them. */
  #favorites: unknown = null;
  #elements: readonly Frozen<Element>[] = [];
  #cell: unknown = null;
  #size: { width: number; height: number } | null = null;
  /** Where it was placed, and by what: it stays there while only the block changes. */
  #anchor: BubbleAnchor | null = null;

  constructor(root: HTMLElement, host: BubbleHost) {
    this.#host = host;
    const { editor, t, layout, state } = host;
    this.#bar = new QuickBar(root.ownerDocument, {
      className: 'devella-bubble',
      label: t('bubble.label'),
      escape: () => editor.focus(),
      drawn: () => {
        this.#size = null;
      },
      notify: (text) => state.notify(text),
    });
    root.append(this.#bar.element);
    const update = () => this.update();
    this.#offs.push(
      editor.on('draw', update),
      editor.on('selectionchange', update),
      editor.on('activity', update),
      editor.on('toolchange', update),
      editor.on('themechange', update),
      // A table's inserts follow its active cell.
      editor.on('tablecellchange', update),
      state.on(update),
      state.onLink(() => {
        if (!this.#bar.element.hidden) this.#bar.openRow('link');
      }),
      layout.on(update),
    );
    this.update();
  }

  get element(): HTMLElement {
    return this.#bar.element;
  }

  /** Builds the bar again when the selection or its blocks changed, and places it. */
  update(): void {
    const { editor, state, layout } = this.#host;
    const ids = editor.getSelection();
    const activity = editor.getActivity();
    if (
      ids.length === 0 ||
      activity.typing !== null ||
      activity.dragging ||
      state.menuOpen ||
      layout.box('find')
    ) {
      this.#hide();
      return;
    }
    this.#refresh(ids);
    const box = editor.getScreenBounds(ids);
    if (!box) {
      this.#hide();
      return;
    }
    const el = this.#bar.element;
    el.hidden = false;
    this.#size ??= { width: el.offsetWidth ?? 0, height: el.offsetHeight ?? 0 };
    const host = layout.host();
    const toolbar = layout.toolbar();
    const top = toolbar
      ? toolbar.y + toolbar.height + TOOLBAR_ROOM
      : (host.insets?.top ?? 0) + TOP_ROOM;
    const panel = layout.box('pages');
    const rightPanel = layout.box('settings');
    const { x: vx, y: vy, zoom } = editor.getViewport();
    const key = JSON.stringify([ids, vx, vy, zoom, host, top, panel, rightPanel]);
    const kept = keepAnchor(this.#anchor, key, box, this.#size, host, EDGE);
    const at = kept ?? placeBubble({ box, size: this.#size, host, top, panel, rightPanel });
    if (!at) {
      this.#hide();
      return;
    }
    // The box it was first placed by stays the reference, so a block that slowly walks away
    // does not drag the bubble along for ever.
    this.#anchor = kept && this.#anchor ? { ...this.#anchor, at } : { key, box, at };
    const transform = `translate(${at.x}px, ${at.y}px)`;
    if (el.style.transform !== transform) el.style.transform = transform;
    this.#bar.moved(at, host);
  }

  destroy(): void {
    for (const off of this.#offs.splice(0)) off();
    this.#bar.element.remove();
  }

  #hide(): void {
    this.#anchor = null;
    if (this.#bar.element.hidden) return;
    this.#bar.close();
    this.#bar.element.hidden = true;
  }

  // The bar is built again only when the theme changed (fill swatches follow the desk's tone), the
  // favourite colours changed, a table's active cell changed, or the document or the selection and
  // with them one of the selected blocks; a pan changes none.
  #refresh(ids: readonly string[]): void {
    const { editor, t, state } = this.#host;
    const doc = editor.getDocument();
    const sameIds =
      ids === this.#ids ||
      (ids.length === this.#ids.length && ids.every((id, i) => id === this.#ids[i]));
    const theme = editor.getResolvedTheme();
    const sameTheme = theme === this.#theme;
    const cell = editor.getActiveTableCell();
    const sameCell = cell === this.#cell;
    this.#cell = cell;
    if (doc === this.#doc && sameIds && sameTheme && sameCell) return;
    this.#doc = doc;
    this.#theme = theme;
    const wanted = new Set(ids);
    const elements = doc.elements.filter((el) => wanted.has(el.id));
    const favorites = doc.favColors;
    const sameFavorites = favorites === this.#favorites;
    this.#favorites = favorites;
    if (
      sameIds &&
      sameTheme &&
      sameCell &&
      sameFavorites &&
      elements.length === this.#elements.length &&
      elements.every((el, i) => el === this.#elements[i])
    ) {
      return;
    }
    if (!sameIds) this.#bar.close();
    this.#ids = ids;
    this.#elements = elements;
    this.#bar.set(bubbleEntries({ editor, t, ids, elements }, () => state.openSettings('bubble')));
  }
}
