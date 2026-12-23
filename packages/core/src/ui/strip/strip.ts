// The tool strip: the settings the active drawing tool uses next, under the toolbar, and under the
// find bar while that is open. It shows when such a tool is on and nothing is selected, stays
// while drawing, hides while typing or a toolbar menu is open, and comes back as soon as the menu
// closes, so it appears right after a tool is picked from Pen▾, Shape▾ or Insert+. Only the
// public editor API is used.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { edgesOf } from '../bounds';
import { QuickBar } from '../bubble/bar';
import { EDGE } from '../bubble/place';
import type { UiLayout } from '../layout';
import type { UiState } from '../state';
import type { PreferenceStorage } from '../storage';
import { isStripTool, stripEntries } from './model';
import { RecentColors } from './recent';

export interface StripHost {
  readonly editor: Editor;
  readonly t: Translate;
  readonly layout: UiLayout;
  readonly state: UiState;
  /** Where the recent colours are kept. */
  readonly storage: PreferenceStorage | null;
}

/** Gap between the toolbar and the strip, px. */
const GAP = 8;
/** Where the strip sits without a toolbar, px from the top. */
const TOP = 12;

export class Strip {
  readonly #host: StripHost;
  readonly #bar: QuickBar;
  readonly #recent: RecentColors;
  readonly #offs: (() => void)[] = [];
  #tool: string | null = null;
  #size: { width: number; height: number } | null = null;

  constructor(root: HTMLElement, host: StripHost) {
    this.#host = host;
    const { editor, t, layout, state, storage } = host;
    this.#recent = new RecentColors(storage);
    this.#bar = new QuickBar(root.ownerDocument, {
      className: 'devella-strip',
      label: t('strip.label'),
      escape: () => editor.focus(),
      drawn: () => {
        this.#size = null;
        if (!this.#bar?.element.hidden) this.#place();
      },
    });
    root.append(this.#bar.element);
    const update = () => this.update();
    this.#offs.push(
      editor.on('toolchange', update),
      editor.on('selectionchange', update),
      editor.on('activity', update),
      state.on(update),
      layout.on(update),
    );
    this.update();
  }

  get element(): HTMLElement {
    return this.#bar.element;
  }

  update(): void {
    const { editor, state } = this.#host;
    const tool = editor.getTool();
    const shown =
      isStripTool(tool) &&
      editor.getSelection().length === 0 &&
      editor.getActivity().typing === null &&
      !state.menuOpen;
    const el = this.#bar.element;
    if (!shown) {
      this.#tool = null;
      this.#bar.close();
      el.hidden = true;
      return;
    }
    el.hidden = false;
    if (tool !== this.#tool) {
      this.#tool = tool;
      this.#build();
    } else {
      this.#place();
    }
  }

  destroy(): void {
    for (const off of this.#offs.splice(0)) off();
    this.#bar.element.remove();
  }

  #build(): void {
    const { editor, t, state } = this.#host;
    const tool = this.#tool;
    if (!isStripTool(tool)) return;
    this.#bar.set(
      stripEntries({
        editor,
        t,
        tool,
        recent: this.#recent,
        changed: () => this.#build(),
        more: () => state.openSettings('strip'),
      }),
    );
  }

  #place(): void {
    const { layout } = this.#host;
    const el = this.#bar.element;
    this.#size ??= { width: el.offsetWidth ?? 0, height: el.offsetHeight ?? 0 };
    const { width, height } = this.#size;
    const host = layout.host();
    const edges = edgesOf(host);
    const left = edges.left + EDGE;
    const bar = layout.toolbar();
    const centre = bar ? bar.x + bar.width / 2 : (edges.left + edges.right) / 2;
    let y = edges.top + TOP;
    if (bar) y = bar.y + bar.height + GAP;
    // The find bar opens under the toolbar too: the strip goes under it.
    const find = layout.box('find');
    if (find) y = Math.max(y, find.y + find.height + GAP);
    let x = Math.max(left, Math.min(centre - width / 2, edges.right - width - EDGE));
    // The settings panel at the right: the strip moves left of it rather than under it.
    const panel = layout.box('settings');
    if (panel && x + width > panel.x - EDGE && y < panel.y + panel.height && y + height > panel.y) {
      x = Math.max(left, panel.x - width - EDGE);
    }
    const at = { x: Math.round(x), y: Math.round(y) };
    const transform = `translate(${at.x}px, ${at.y}px)`;
    if (el.style.transform !== transform) el.style.transform = transform;
    this.#bar.moved(at, host);
  }
}
