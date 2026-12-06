// The editor's rich text commands: formatting text boxes and sticky notes (while typing: the
// selection; otherwise all of each block's text, one undo step), reading their format, and
// following links, and the selection in the text being typed (what the format bubble shows over).
// Also what a press on rich text on the canvas does at once: a checklist box ticks, and Ctrl/Cmd +
// click follows a link.

import { fitViewport } from '../input/viewport';
import type { Element, NoteElement, TextElement } from '../model';
import { localBox, type Point, toLocal } from '../model/geometry';
import { sheetBox } from '../pages';
import { elementsById, originOf } from '../selection/hit';
import type { DocumentStore, Frozen } from '../store';
import { blockLayout } from '../text/blocks';
import { toggleCheck, wholeRange } from './edit';
import { applyFormat, formatOf, type TextFormat, type TextFormatState } from './format';
import { checkAt, linkAt } from './layout';
import { isPageLink, normalizeLink, pageOfLink } from './links';
import { parseRichText, serializeRichText } from './markdown';
import { type TextSelection, TextSelectionEvents } from './selection';

/** Rich text commands on the editor. */
export interface RichTextCommands {
  /**
   * Formats text: while typing in a text box or sticky note, its selection (a caret: the word
   * around it); otherwise all the text of blocks `ids` (default: the selected ones), one undo
   * step. Locked blocks are left alone. Returns false when nothing changed or the format is not
   * valid (a link that may not be one, a colour that is not `#rrggbb`).
   */
  formatText(format: TextFormat, ids?: Iterable<string>): boolean;
  /**
   * The format of the text being typed (its selection), or else of all the text of blocks `ids`
   * (default: the selected ones): a mark only when all of it has it. Null when none of them is a
   * text box or sticky note.
   */
  getTextFormat(ids?: Iterable<string>): TextFormatState | null;
  /**
   * Follows a link: `#Page name` (or `#<page id>`) shows that page; a web, mail or phone address
   * opens in a new tab. Returns false when there is no such page or the address may not be a link.
   */
  openLink(href: string): boolean;
  /**
   * The selection in the text box or sticky note being typed in: its block, words, whether it is
   * a caret, and where it is on screen. Null when no rich text is being typed. The `textselection`
   * event says when it changes.
   */
  getTextSelection(): TextSelection | null;
  /**
   * Gives keyboard focus back to the text being typed, with the selection it had (after UI such as
   * the link box took it). False when nothing rich is being typed.
   */
  focusText(): boolean;
}

/** What a press on part of a block does at once, and the cursor over it. */
export interface BlockAction {
  cursor: string;
  run(): void;
}

export interface RichTextHost {
  readonly store: DocumentStore;
  /** The selected ids. */
  selection(): readonly string[];
  /** The text editing: the block typed in, and the format of its selection. */
  readonly editing: {
    readonly editing: string | null;
    format(format: TextFormat): boolean;
    formatState(): TextFormatState | null;
    selection(): TextSelection | null;
    refocus(): boolean;
  };
  /** The canvas size, or null before it is laid out. */
  size(): { width: number; height: number } | null;
  /** Opens an address in a new tab. */
  open(url: string): void;
}

type TextBlock = Frozen<TextElement> | Frozen<NoteElement>;

const isTextBlock = (el: Frozen<Element> | undefined): el is TextBlock =>
  el?.type === 'text' || el?.type === 'note';

/** Screen px around a checklist box that still ticks it. */
const HIT_PX = 4;

export class RichTextActions {
  readonly #host: RichTextHost;
  readonly commands: RichTextCommands;
  /** `textselection` and `linkrequest`. */
  readonly events: TextSelectionEvents = new TextSelectionEvents();

  constructor(host: RichTextHost) {
    this.#host = host;
    this.commands = {
      formatText: (format, ids) => this.#format(format, ids),
      getTextFormat: (ids) => this.#formatState(ids),
      openLink: (href) => this.openLink(href),
      getTextSelection: () => host.editing.selection(),
      focusText: () => host.editing.refocus(),
    };
  }

  /** The selection in the text being typed changed. */
  selected(): void {
    this.events.selected(this.#host.editing.selection());
  }

  /** Follows `href` (see `RichTextCommands.openLink`). */
  openLink(href: string): boolean {
    const host = this.#host;
    const url = normalizeLink(href);
    if (!url) return false;
    if (!isPageLink(url)) {
      host.open(url);
      return true;
    }
    const doc = host.store.document;
    const sheet = pageOfLink(doc, url);
    const size = host.size();
    if (!sheet || !size) return false;
    host.store.setViewport(fitViewport(sheetBox(doc, sheet), size.width, size.height));
    return true;
  }

  /**
   * What a press at world point `at` on text box or note `el` does at once: on a checklist box,
   * tick it; with Ctrl/Cmd (`mod`) on a link, follow it. Null elsewhere.
   */
  action(el: Frozen<Element>, at: Point, mod: boolean): BlockAction | null {
    if (mod) {
      const href = this.linkAt(el, at);
      return href ? { cursor: 'pointer', run: () => this.openLink(href) } : null;
    }
    const spot = this.#spot(el, at);
    if (!spot || spot.el.locked) return null;
    const { el: block, layout, point, width } = spot;
    const zoom = this.#host.store.document.viewport.zoom;
    const index = checkAt(layout, point, width, block.style.align, HIT_PX / zoom);
    if (index === null) return null;
    return { cursor: 'pointer', run: () => this.#tick(block.id, index) };
  }

  /** The address of the link at world point `at` in text box or note `el`, or null. */
  linkAt(el: Frozen<Element>, at: Point): string | null {
    const spot = this.#spot(el, at);
    return spot ? linkAt(spot.layout, spot.point, spot.width, spot.el.style.align) : null;
  }

  // Where world point `at` falls in the text of `el`, a text box or note.
  #spot(el: Frozen<Element>, at: Point) {
    if (!isTextBlock(el)) return null;
    const doc = this.#host.store.document;
    const local = toLocal(el, originOf(doc, el), at);
    const box = localBox(el);
    const pad = el.type === 'note' ? el.padding : 0;
    const point = { x: local.x - box.x - pad, y: local.y - box.y - pad };
    return { el, layout: blockLayout(el), point, width: box.width - 2 * pad };
  }

  #tick(id: string, index: number): void {
    this.#host.store.change(
      (draft) => {
        draft.updateElement(id, (el) => {
          if (el.type !== 'text' && el.type !== 'note') return;
          el.text = serializeRichText(toggleCheck(parseRichText(el.text), index));
        });
      },
      { origin: 'user' },
    );
  }

  #blocks(ids: Iterable<string> | undefined): TextBlock[] {
    const byId = elementsById(this.#host.store.document);
    return [...(ids ?? this.#host.selection())].map((id) => byId.get(id)).filter(isTextBlock);
  }

  #format(format: TextFormat, ids: Iterable<string> | undefined): boolean {
    const host = this.#host;
    const { editing } = host.editing;
    if (editing && ids === undefined) return host.editing.format(format);
    const blocks = this.#blocks(ids).filter((el) => !el.locked && el.id !== editing);
    const next = new Map<string, string>();
    for (const el of blocks) {
      const text = parseRichText(el.text);
      const formatted = applyFormat(text, wholeRange(text), format, el.style.fontSize);
      if (!formatted) return false;
      const markdown = serializeRichText(formatted);
      if (markdown !== el.text) next.set(el.id, markdown);
    }
    if (!next.size) return false;
    return host.store.change(
      (draft) => {
        for (const [id, markdown] of next) {
          draft.updateElement(id, (el) => {
            if (el.type === 'text' || el.type === 'note') el.text = markdown;
          });
        }
      },
      { origin: 'api' },
    );
  }

  #formatState(ids: Iterable<string> | undefined): TextFormatState | null {
    const host = this.#host;
    if (host.editing.editing && ids === undefined) {
      const state = host.editing.formatState();
      if (state) return state;
    }
    const states = this.#blocks(ids).map((el) => {
      const text = parseRichText(el.text);
      return formatOf(text, wholeRange(text));
    });
    const first = states[0];
    if (!first) return null;
    const all = <K extends keyof TextFormatState>(key: K, none: TextFormatState[K]) =>
      states.every((state) => state[key] === first[key]) ? first[key] : none;
    return {
      bold: all('bold', false),
      underline: all('underline', false),
      link: all('link', null),
      highlight: all('highlight', null),
      list: all('list', null),
      heading: all('heading', null),
    };
  }
}
