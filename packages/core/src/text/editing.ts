// Typing into a text box, sticky note, shape label, table cell or to-do line: a surface laid
// exactly over the text, with its font, size, colour, alignment, turn and the zoom (placement.ts).
// Text boxes and sticky notes are typed as rich text in a contenteditable surface
// (richtext/surface.ts); the others, plain text, in a <textarea>. Every keystroke is a store change
// under one undo key, so making a block and typing into it is one undo step. Esc or a click
// outside ends the edit; a text box left empty is removed. Each kind of block says how its text is read, placed and stored
// (an `EditTarget`, see edit-target.ts and targets.ts); a target can also move the edit within its
// block: on Tab (a table's next cell), or on keys and line breaks it takes itself (a to-do list's
// next item). Other blocks leave Tab to the host (a shape or note adds a connected block).

import { AS_CHOSEN, DARK_CANVAS, type Palette, toneOfColor } from '../color';
import type { Translate } from '../i18n';
import type { Element } from '../model';
import { INK } from '../render/text';
import type { TextFormat, TextFormatState } from '../richtext/format';
import { LINK_INK } from '../richtext/highlights';
import type { TextSelection } from '../richtext/selection';
import type { RichSurface } from '../richtext/surface';
import { elementsById } from '../selection/hit';
import type { DocumentStore, Frozen } from '../store';
import type { EditMove, EditTarget, EditText } from './edit-target';
import { placeOver } from './placement';
import { EditSurfaces } from './surfaces';
import { editTargetOf, usable } from './targets';

export interface TextEditingHost {
  readonly store: DocumentStore;
  readonly t: Translate;
  /** The editor's container: the textarea goes in it, over the canvas. */
  readonly container: HTMLElement;
  readonly svg: SVGSVGElement;
  /**
   * Hides the block's own drawn text while the textarea shows it (null: none), or only `part` of
   * it (a table cell's `data-part`).
   */
  setEditing(id: string | null, part?: string): void;
  /** The edit of `id` ended; `kept` is false when an empty text box was removed. */
  ended(id: string, kept: boolean): void;
  /**
   * Tab (Shift + Tab: `back`) while typing in block `id`, when the block has no next part to go
   * to: true when the host took it (a connected block, see connect/api.ts).
   */
  tab?(id: string, back: boolean): boolean;
  /** Ctrl/Cmd + click on a link while typing. */
  follow?(href: string): void;
  /** The selection in the rich text being typed changed. */
  selected?(): void;
  /** Ctrl/Cmd + K in the rich text being typed in block `id`. */
  link?(id: string): void;
}

interface Session {
  id: string;
  key: string;
  /** How this edit reads, places and stores the text. */
  target: EditTarget;
  /** The block was made for this edit: an empty one is taken back without an undo step. */
  created: boolean;
  /** The text as it was, and its words: unchanged words keep any Markdown it had. */
  before: EditText;
  /** Readies the block for its first keystroke (a shape gets its label). */
  prepare?: (el: Element) => void;
}

/** Options for `TextEditing.start`. */
export interface EditStart {
  /** The undo key the block was just made under, if it was. */
  key?: string;
  /** Runs on the block with the first keystroke, in the same undo step. */
  prepare?: (el: Element) => void;
  /** Types into this part of the block instead of its own text (one table cell). */
  target?: EditTarget;
}

let keys = 0;

/** An undo key for one edit session. */
export function editKey(): string {
  keys += 1;
  return `text-edit-${keys}`;
}

export class TextEditing {
  readonly #host: TextEditingHost;
  readonly #surfaces: EditSurfaces;
  #session: Session | null = null;

  constructor(host: TextEditingHost) {
    this.#host = host;
    this.#surfaces = new EditSurfaces({
      container: host.container,
      svg: host.svg,
      input: () => this.#input(),
      write: (markdown) => this.#write(markdown),
      key: (event) => this.#key(event),
      blur: () => this.commit(),
      follow: (href) => host.follow?.(href),
      selected: () => host.selected?.(),
      link: () => this.#session && host.link?.(this.#session.id),
    });
  }

  // The textarea plain text is typed in.
  get #area(): HTMLTextAreaElement {
    return this.#surfaces.area;
  }

  // The surface rich text is typed in.
  get #rich(): RichSurface {
    return this.#surfaces.rich;
  }

  /**
   * Formats the selection of the rich text being typed (a caret: the word around it). False when
   * nothing rich is being typed, or the format is not valid.
   */
  format(format: TextFormat): boolean {
    return this.#session?.target.rich === true && this.#rich.format(format);
  }

  /** The format of the selection of the rich text being typed, or null. */
  formatState(): TextFormatState | null {
    return this.#session?.target.rich ? this.#rich.formatState() : null;
  }

  /** The selection in the rich text being typed, or null. */
  selection(): TextSelection | null {
    const session = this.#session;
    const found = session?.target.rich ? this.#rich.selection() : null;
    if (!session || !found) return null;
    const { rect, ...rest } = found;
    const origin = this.#host.svg.getBoundingClientRect?.();
    const box =
      rect && origin
        ? {
            x: rect.left - origin.left,
            y: rect.top - origin.top,
            width: rect.width,
            height: rect.height,
          }
        : null;
    return { id: session.id, ...rest, box };
  }

  /** Focuses the rich text being typed again, with its selection. False when there is none. */
  refocus(): boolean {
    if (!this.#session?.target.rich) return false;
    this.#rich.refocus();
    return true;
  }

  /** The id of the block being typed in, or null. */
  get editing(): string | null {
    return this.#session?.id ?? null;
  }

  /**
   * Starts typing into block `id` (a text box, note, shape label or table cell), ending any other
   * edit first. Returns false when `id` has no text to type into.
   */
  start(id: string, options: EditStart = {}): boolean {
    const { key, prepare, target } = options;
    const current = this.#session;
    if (current?.id === id && (!target || target.part === current.target.part)) return true;
    this.commit();
    const found = this.#element(id, target);
    if (!found) return false;
    this.#open({
      id,
      key: key ?? editKey(),
      target: found.target,
      created: key !== undefined,
      before: found.target.read(found.el),
      prepare,
    });
    return true;
  }

  /** Ends the edit: the text is kept, and an empty text box is removed. */
  commit(): void {
    const session = this.#session;
    if (!session) return;
    this.#session = null;
    this.#surfaces.hide(session.target.rich === true);
    this.#host.setEditing(null);
    const { store } = this.#host;
    const found = this.#element(session.id, session.target);
    const end = found?.target.end(found.el) ?? null;
    if (end === 'remove') {
      if (!(session.created && store.discard(session.key, 'user'))) {
        store.change((draft) => draft.removeElements([session.id]), {
          origin: 'user',
          key: session.key,
        });
      }
    } else if (end === 'discard') {
      if (session.created) store.discard(session.key, 'user');
    } else if (end) {
      store.change((draft) => draft.updateElement(session.id, end), {
        origin: 'user',
        key: session.key,
      });
    }
    this.#host.ended(session.id, found !== undefined && end !== 'remove');
  }

  /** Lays the textarea over the block again (after a change, a pan or a zoom). */
  position(): void {
    const session = this.#session;
    if (!session) return;
    const doc = this.#host.store.document;
    const found = this.#element(session.id, session.target);
    if (!found) {
      // Undone, deleted or replaced by a load: nothing to commit to.
      this.#session = null;
      this.#surfaces.hide(session.target.rich === true);
      this.#host.setEditing(null);
      this.#host.ended(session.id, false);
      return;
    }
    // Placed as it will be after the first keystroke readies it (a new label's style).
    let el = found.el;
    if (session.prepare) {
      const copy = structuredClone(el) as Element;
      session.prepare(copy);
      el = copy;
    }
    const rich = session.target.rich === true;
    const node = this.#surfaces.node(rich);
    const frame = found.target.frame(el, this.#surfaces.value(rich));
    const surface = this.#surface(el.id);
    const color = found.target.ink(el, surface.palette) ?? surface.ink();
    if (session.target.rich) {
      this.#rich.restyle(frame.style);
      // Links in their ink on the surface below; highlighted words dark on their pale band.
      node.style.setProperty('--rich-link', surface.palette.ink(LINK_INK));
      node.style.setProperty('--rich-marked', toneOfColor(color) === 'light' ? INK.dark : color);
    }
    placeOver(node, frame, el, doc, color);
  }

  destroy(): void {
    this.commit();
    this.#surfaces.destroy();
  }

  // Block `id` and how it is typed into: `target`, or its kind's own.
  #element(
    id: string,
    target?: EditTarget,
  ): { el: Frozen<Element>; target: EditTarget } | undefined {
    const el = elementsById(this.#host.store.document).get(id);
    const usableTarget = target ? usable(target, el) : editTargetOf(el);
    return el && usableTarget ? { el, target: usableTarget } : undefined;
  }

  // Shows the surface for `session`, focused, with the caret at `caret` (default: the end).
  #open(session: Session, caret?: number): void {
    const { id, target } = session;
    const previous = this.#session;
    const rich = target.rich === true;
    if (previous && previous.target.rich !== target.rich) {
      this.#surfaces.hide(previous.target.rich === true);
    }
    this.#session = session;
    const el = this.#element(id, target)?.el;
    this.#surfaces.show(
      rich,
      session.before,
      el,
      target.label?.(this.#host.t) ?? this.#host.t('text.editor'),
    );
    this.#host.setEditing(id, target.part);
    this.position();
    this.#surfaces.focus(rich, () => this.#session === session, caret);
  }

  // Tab and Shift + Tab: the edit moves within the block (a table's next cell).
  #move(back: boolean): void {
    const session = this.#session;
    const found = session && this.#element(session.id, session.target);
    const step = found?.target.next?.(found.el, back);
    if (session && step) this.#go(session, step);
  }

  // The edit goes on in another part of the same block, as a new undo step unless `step` keeps
  // the same one. A change that readies the next part (a new row) belongs to that step.
  #go(session: Session, step: EditMove): void {
    const key = step.sameStep ? session.key : editKey();
    if (step.change) this.#host.store.change(step.change, { origin: 'user', key });
    const next = this.#element(session.id, step.target);
    if (!next) return;
    this.#open(
      {
        id: session.id,
        key,
        target: next.target,
        created: step.sameStep === true && session.created,
        before: next.target.read(next.el),
      },
      step.caret,
    );
  }

  // What the block is drawn on, read back from where it is drawn: its palette (loose on a dark
  // canvas, the scene marks its layer `data-tone="dark"` and colours are derived tones) and its
  // automatic ink, from the stylesheet (paper, canvas colour or theme) through `--devella-ink`.
  #surface(id: string): { palette: Palette; ink: () => string } {
    const node = this.#host.svg.querySelector?.(`[data-id="${CSS.escape(id)}"]`);
    const layer = node?.closest?.('[data-layer="loose"]');
    const palette = layer?.getAttribute('data-tone') === 'dark' ? DARK_CANVAS : AS_CHOSEN;
    const ink = () => {
      const win = this.#host.container.ownerDocument.defaultView;
      const value = node && win?.getComputedStyle(node).getPropertyValue('--devella-ink').trim();
      return value || INK.dark;
    };
    return { palette, ink };
  }

  #input(): void {
    const session = this.#session;
    if (!session) return;
    const area = this.#area;
    const value = area.value;
    const found = this.#element(session.id, session.target);
    if (!found) return;
    if (value.includes('\n') && found.target.lineBreak) {
      const caret = area.selectionStart ?? value.length;
      const step = found.target.lineBreak(found.el, value, caret);
      if (step) {
        this.#go(session, step);
        return;
      }
    }
    this.#write(value);
  }

  // Stores what is typed, `value`, in the block being typed in.
  #write(value: string): void {
    const session = this.#session;
    if (!session) return;
    const found = this.#element(session.id, session.target);
    if (!found) return;
    this.#host.store.change(
      (draft) => {
        draft.updateElement(session.id, (el) => {
          session.prepare?.(el);
          found.target.write(el, value, session.before);
        });
      },
      { origin: 'user', key: session.key },
    );
    this.position();
  }

  #key(event: KeyboardEvent): void {
    // Typing never reaches the canvas's shortcuts (or the host page's).
    event.stopPropagation();
    if (event.isComposing) return;
    const modified = event.ctrlKey || event.metaKey || event.altKey;
    const session = this.#session;
    const found = session && !modified ? this.#element(session.id, session.target) : undefined;
    if (session && found?.target.key) {
      const area = this.#area;
      const value = area.value;
      const start = area.selectionStart ?? value.length;
      const step = found.target.key(found.el, {
        key: event.key,
        shiftKey: event.shiftKey,
        value,
        start,
        end: area.selectionEnd ?? start,
      });
      if (step) {
        event.preventDefault();
        if (step === 'end') {
          this.#host.svg.focus?.({ preventScroll: true });
          this.commit();
        } else {
          this.#go(session, step);
        }
        return;
      }
    }
    if (event.key === 'Tab' && !modified && session) {
      // Within the block (a table's next cell), or else whatever the host does with it.
      if (session.target.next) {
        event.preventDefault();
        this.#move(event.shiftKey);
        return;
      }
      if (this.#host.tab?.(session.id, event.shiftKey)) {
        event.preventDefault();
        return;
      }
    }
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      // Keys go back to the canvas, which then has the block selected.
      this.#host.svg.focus?.({ preventScroll: true });
      this.commit();
    }
  }
}
