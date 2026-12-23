// The format bubble over selected words while typing in a text box or sticky note (spec, "Teks
// kaya"): it shows once words are selected, after the mouse button is released or as Shift +
// arrows select them, and follows the selection as the canvas pans. Its buttons don't take focus,
// so the selection stays. The link button (or Ctrl/Cmd + K) opens the link box under it, which
// suggests page names; the box takes focus without ending the edit (`data-devella-keeps-typing`)
// and hands it back to the text when it closes. Beside an open settings panel, never under it.
// Hidden while a toolbar menu is open. The quick-settings bubble hides while typing, so the two
// never show together. Only the public editor API is used.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { TextSelection } from '../../richtext/selection';
import { KEEPS_TYPING } from '../../text/surfaces';
import { QuickBar } from '../bubble/bar';
import { placeBubble } from '../bubble/place';
import type { UiLayout } from '../layout';
import type { UiState } from '../state';
import { formatEntries } from './entries';

export interface FormatBubbleHost {
  readonly editor: Editor;
  readonly t: Translate;
  readonly layout: UiLayout;
  readonly state: UiState;
  /** Shortcuts are written the Mac way. */
  readonly mac: boolean;
}

/** Room between the selected words and the bubble, px. */
const GAP = 10;
/** Room kept under a toolbar at the top, or from the top edge when it is at the bottom, px. */
const TOOLBAR_ROOM = 8;
const TOP_ROOM = 8;

export class FormatBubble {
  readonly #host: FormatBubbleHost;
  readonly #bar: QuickBar;
  readonly #offs: (() => void)[] = [];
  /** What the entries were built from, so they are built again only when it changes. */
  #built = '';
  #size: { width: number; height: number } | null = null;

  constructor(root: HTMLElement, host: FormatBubbleHost) {
    this.#host = host;
    const { editor, t, layout, state } = host;
    this.#bar = new QuickBar(root.ownerDocument, {
      className: 'devella-format-bubble',
      label: t('format.label'),
      escape: () => editor.focusText(),
      drawn: () => {
        this.#size = null;
      },
    });
    this.#bar.element.setAttribute(KEEPS_TYPING, '');
    root.append(this.#bar.element);
    const update = () => this.update();
    this.#offs.push(
      editor.on('textselection', update),
      editor.on('draw', update),
      editor.on('activity', update),
      editor.on('linkrequest', () => this.openLink()),
      state.onLink(() => this.openLink()),
      state.on(update),
      layout.on(update),
    );
  }

  get element(): HTMLElement {
    return this.#bar.element;
  }

  /** Shows the bubble with the link box open, over the selection or the caret. */
  openLink(): void {
    const selection = this.#selection();
    if (!selection) return;
    this.#refresh(selection, true);
    this.#bar.element.hidden = false;
    this.#bar.openRow('link');
    this.update();
  }

  /** Shows, fills and places the bubble, or hides it. */
  update(): void {
    const { state, layout } = this.#host;
    const selection = this.#selection();
    const linking = this.#bar.open === 'link';
    const words =
      selection !== null &&
      !selection.collapsed &&
      !selection.selecting &&
      selection.text.trim() !== '';
    if (!selection?.box || state.menuOpen || !(words || linking)) {
      this.#hide();
      return;
    }
    // The open link box is not drawn again: that would drop what is typed in it.
    if (!linking) this.#refresh(selection, false);
    const el = this.#bar.element;
    el.hidden = false;
    this.#size ??= { width: el.offsetWidth ?? 0, height: el.offsetHeight ?? 0 };
    const host = layout.host();
    const toolbar = layout.toolbar();
    const top = toolbar
      ? toolbar.y + toolbar.height + TOOLBAR_ROOM
      : (host.insets?.top ?? 0) + TOP_ROOM;
    const at = placeBubble({
      box: selection.box,
      size: this.#size,
      host,
      top,
      panel: layout.box('pages'),
      rightPanel: layout.box('settings'),
      gap: GAP,
    });
    if (!at) {
      this.#hide();
      return;
    }
    const transform = `translate(${at.x}px, ${at.y}px)`;
    if (el.style.transform !== transform) el.style.transform = transform;
    this.#bar.moved(at, host);
  }

  destroy(): void {
    for (const off of this.#offs.splice(0)) off();
    this.#bar.element.remove();
  }

  // The selection in the text being typed, while it is typed and nothing is dragged.
  #selection(): TextSelection | null {
    const { editor } = this.#host;
    const activity = editor.getActivity();
    const selection = editor.getTextSelection();
    if (!selection || activity.dragging || activity.typing !== selection.id) return null;
    return selection;
  }

  #hide(): void {
    if (this.#bar.element.hidden) return;
    this.#bar.close();
    this.#bar.element.hidden = true;
  }

  // The entries for `selection`, built again when its format or block changed (or `force`).
  #refresh(selection: TextSelection, force: boolean): void {
    const { editor, t, mac } = this.#host;
    const state = editor.getTextFormat();
    if (!state) return;
    const block = editor.getDocument().elements.find((el) => el.id === selection.id);
    const baseSize = block && 'style' in block ? block.style.fontSize : 0;
    const built = JSON.stringify([selection.id, baseSize, state]);
    if (built === this.#built && !force) return;
    this.#built = built;
    this.#bar.set(
      formatEntries({ editor, t, mac, state, baseSize, done: () => editor.focusText() }),
    );
  }
}
