// Draws bar entries (model.ts): the bubble's and the strip's row of buttons, and the sub-bubble
// (sub.ts) a chip or field opens, anchored to it. A choice runs and closes the sub-bubble; the
// text size control keeps it open (controls/px-stepper.ts). Esc closes it and hands the keyboard
// back to its chip; a press outside the bar closes it too. Opening, switching or closing one never
// draws the main row again, so the bar keeps its size and its place. Presses don't take focus from
// the canvas (except the picker and the fields, which need it), so keys still reach the editor.

import { bubbleIcon } from './icons';
import type { BarEntry, BarPicker, Face } from './model';
import { SubBubble, type SubEntry } from './sub';

export interface QuickBarOptions {
  className: string;
  label: string;
  /** Esc with no row open: hand the keyboard back to the canvas. */
  escape(): void;
  /** The bar was drawn again, so its size may have changed. */
  drawn(): void;
  /** Shows a short message ("Saved to favorites"). Without it, none shows. */
  notify?(text: string): void;
}

/** What a button shows (model.ts `Face`); the settings panel draws its buttons with it too. */
export function faceElement(doc: Document, face: Face): Element {
  if ('icon' in face) {
    const svg = bubbleIcon(doc, face.icon);
    if (face.text === undefined) return svg;
    const both = doc.createElement('span');
    both.className = 'devella-bb-icontext';
    const text = doc.createElement('span');
    text.textContent = face.text;
    both.append(svg, text);
    return both;
  }
  const span = doc.createElement('span');
  if ('text' in face) {
    span.className = 'devella-bb-text';
    span.textContent = face.text;
    if (face.font) {
      span.className += ' devella-bb-font';
      span.style.fontFamily = `"${face.font.replace(/["\\]/g, '')}", cursive`;
    }
  } else if ('color' in face) {
    span.className = 'devella-dot';
    if (face.color === null) span.className += ' devella-dot-none';
    else if (face.color === 'auto') span.className += ' devella-dot-auto';
    else span.style.background = face.color;
  } else {
    span.className = 'devella-th';
    span.style.height = `${face.bar}px`;
  }
  return span;
}

/**
 * Names button `b`: its tooltip is `label`. When the face is words the label does not contain
 * (a choice with a longer tip), the words are its name and the tip its description, so what is
 * read out matches what is seen.
 */
export function nameButton(b: Element, label: string, face: Face): void {
  b.setAttribute('data-tip', label);
  // With an icon, the label tells apart faces that share their words (15° left and right); a
  // sample in a font ("Aa") is named by its label, the font's name.
  const text = 'text' in face && !('icon' in face) && !('font' in face) ? face.text : undefined;
  if (text && !label.toLowerCase().includes(text.toLowerCase())) {
    b.setAttribute('aria-label', text);
    b.setAttribute('aria-description', label);
  } else {
    b.setAttribute('aria-label', label);
  }
}

/** The colour picker (the browser's own) as a rainbow dot. */
export function pickerElement(doc: Document, entry: BarPicker): HTMLElement {
  const label = doc.createElement('label');
  label.className = 'devella-bb devella-bb-swatch devella-bb-picker';
  label.setAttribute('data-id', entry.id);
  label.setAttribute('data-tip', entry.label);
  const dot = doc.createElement('span');
  dot.className = 'devella-dot devella-dot-pick';
  if (entry.pressed) {
    label.setAttribute('data-picked', '');
    dot.style.background = entry.value;
  }
  const input = doc.createElement('input');
  input.type = 'color';
  input.value = entry.value;
  input.setAttribute('aria-label', entry.label);
  input.addEventListener('change', () => entry.pick(input.value));
  label.append(dot, input);
  return label;
}

export class QuickBar {
  readonly element: HTMLElement;
  readonly #doc: Document;
  readonly #main: HTMLElement;
  readonly #sub: SubBubble;
  readonly #drawn: () => void;
  readonly #notify: ((text: string) => void) | undefined;
  #entries: readonly BarEntry[] = [];
  #open: string | null = null;
  /** The chips and fields of the main row, by id. */
  readonly #chips = new Map<string, HTMLElement>();
  /** Where the owner put the bar, and the editor's size, for placing the sub-bubble. */
  #at: { x: number; y: number } | null = null;
  #host: { width: number; height: number } | null = null;
  /** The main row's size and the open chip's place in it, measured once per draw. */
  #measured: { width: number; height: number; chipX: number; chipWidth: number } | null = null;
  /** A size slider in the sub-bubble is being dragged. */
  #live = false;
  /** Entries came in while it was: draw them when the drag ends. */
  #stale = false;
  /** Stops closing the sub-bubble on a press outside the bar; set while one is open. */
  #outside: (() => void) | null = null;

  constructor(doc: Document, options: QuickBarOptions) {
    this.#doc = doc;
    this.#drawn = options.drawn;
    this.#notify = options.notify;
    const el = doc.createElement('div');
    el.className = `devella-bar ${options.className}`;
    el.setAttribute('role', 'toolbar');
    el.setAttribute('aria-label', options.label);
    el.hidden = true;
    this.#main = doc.createElement('div');
    this.#main.className = 'devella-bar-main';
    this.#sub = new SubBubble(doc);
    el.append(this.#main, this.#sub.element);
    const keepFocus = (event: Event) => {
      const target = event.target as Element | null;
      if (!target?.closest?.('input, .devella-bb-picker')) event.preventDefault();
    };
    el.addEventListener('pointerdown', keepFocus);
    el.addEventListener('mousedown', keepFocus);
    el.addEventListener('keydown', (event: KeyboardEvent) => {
      // Enter and Space press the focused button; they are not the editor's (Enter would start
      // typing into the selection instead).
      const target = event.target as Element | null;
      if ((event.key === 'Enter' || event.key === ' ') && target?.closest?.('button')) {
        event.stopPropagation();
        return;
      }
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      // Esc closes the sub-bubble first and hands the keyboard back to its chip.
      if (this.#open !== null) {
        const chip = this.#chips.get(this.#open);
        this.#toggle(null);
        chip?.focus();
      } else options.escape();
    });
    this.element = el;
  }

  /** The chip or field whose sub-bubble is open, or null. */
  get open(): string | null {
    return this.#open;
  }

  /**
   * Shows `entries`; a sub-bubble stays open while its chip is still there. While a size slider
   * is dragged, the bar is drawn once the drag ends.
   */
  set(entries: readonly BarEntry[]): void {
    this.#entries = entries;
    if (this.#open !== null && !this.#find(this.#open)) this.#setOpen(null);
    if (this.#live) {
      this.#stale = true;
      return;
    }
    this.#render();
  }

  /** Closes the open sub-bubble. */
  close(): void {
    if (this.#open !== null) this.#toggle(null);
  }

  /** Opens the sub-bubble of chip or field `id` (its input focused), if the bar has it. */
  openRow(id: string): void {
    if (this.#find(id)) this.#toggle(id);
  }

  /**
   * The owner placed the bar at `at` (px from the editor's top-left corner) in an editor of size
   * `host`: the open sub-bubble goes under or over it.
   */
  moved(at: { x: number; y: number }, host: { width: number; height: number }): void {
    this.#at = at;
    this.#host = host;
    this.#placeSub();
  }

  #find(id: string): SubEntry | undefined {
    return this.#entries.find(
      (e): e is SubEntry =>
        e !== 'sep' &&
        (e.kind === 'chip' || e.kind === 'size' || e.kind === 'field') &&
        e.id === id,
    );
  }

  // Opens or closes a sub-bubble without drawing the main row again, so the bar keeps its size.
  #toggle(id: string | null, keyboard = false): void {
    this.#setOpen(id);
    this.#drawSub();
    if (id === null) return;
    if (keyboard || this.#find(id)?.kind === 'field') this.#sub.focus();
  }

  #setOpen(id: string | null): void {
    this.#open = id;
    this.#measured = null;
    for (const [chipId, chip] of this.#chips) {
      chip.setAttribute('aria-expanded', String(chipId === id));
    }
    // A field (the link box) is left to its owner: a press outside ends typing, which hides it.
    const field = id !== null && this.#find(id)?.kind === 'field';
    if (id !== null && !field && !this.#outside) {
      // The editor's shadow root (or document): presses inside it have their real targets there.
      const root = this.element.getRootNode?.();
      if (!root) return;
      const outside = (event: Event) => {
        if (!this.element.contains(event.target as Node | null)) this.#toggle(null);
      };
      root.addEventListener('pointerdown', outside, true);
      this.#outside = () => root.removeEventListener('pointerdown', outside, true);
    } else if ((id === null || field) && this.#outside) {
      this.#outside();
      this.#outside = null;
    }
  }

  #render(): void {
    this.#stale = false;
    this.#live = false;
    this.#chips.clear();
    this.#main.replaceChildren(...this.#entries.map((entry) => this.#entry(entry)));
    this.#measured = null;
    this.#drawSub();
    this.#drawn();
  }

  #drawSub(): void {
    const open = this.#open === null ? undefined : this.#find(this.#open);
    if (!open) {
      this.#sub.clear();
      return;
    }
    this.#sub.draw(open, {
      face: (face) => faceElement(this.#doc, face),
      pick: (choice) => {
        this.#setOpen(null);
        choice.run();
        this.#render();
      },
      done: () => {
        this.#setOpen(null);
        this.#render();
      },
      live: (dragging) => {
        this.#live = dragging;
        if (!dragging && this.#stale) this.#render();
      },
      notify: (text) => this.#notify?.(text),
    });
    this.#placeSub();
  }

  #placeSub(): void {
    const at = this.#at;
    const host = this.#host;
    const chip = this.#open === null ? undefined : this.#chips.get(this.#open);
    if (!at || !host || !chip) return;
    const el = this.element;
    this.#measured ??= {
      width: el.offsetWidth ?? 0,
      height: el.offsetHeight ?? 0,
      chipX: chip.offsetLeft ?? 0,
      chipWidth: chip.offsetWidth ?? 0,
    };
    const { width, height, chipX, chipWidth } = this.#measured;
    this.#sub.place(
      { x: at.x, y: at.y, width, height },
      { x: at.x + chipX, width: chipWidth },
      host,
    );
  }

  #entry(entry: BarEntry): HTMLElement {
    if (entry === 'sep') {
      const sep = this.#doc.createElement('span');
      sep.className = 'devella-bar-sep';
      sep.setAttribute('role', 'separator');
      return sep;
    }
    if (entry.kind === 'picker') return this.#picker(entry);
    const b = this.#button(entry.id, entry.label, entry.face);
    if (entry.kind === 'button') {
      if (entry.pressed !== undefined) b.setAttribute('aria-pressed', String(entry.pressed));
      if (entry.danger) b.className += ' devella-bb-danger';
      if (entry.disabled) b.disabled = true;
      b.addEventListener('click', () => entry.run());
      return b;
    }
    if (entry.kind === 'field' && entry.pressed) b.setAttribute('data-on', '');
    if (entry.kind === 'chip' && 'color' in entry.face) {
      // A colour chip is its dot alone, no caret (the prototype's `.cchip`).
      b.className += ' devella-bb-chip devella-bb-color';
    } else if (entry.kind === 'chip' || entry.kind === 'size') {
      b.className += ' devella-bb-chip';
      const caret = this.#doc.createElement('span');
      caret.className = 'devella-bb-caret';
      b.append(caret);
    }
    b.setAttribute('aria-haspopup', entry.kind === 'chip' && entry.list ? 'listbox' : 'true');
    b.setAttribute('aria-expanded', String(this.#open === entry.id));
    b.setAttribute('aria-controls', this.#sub.id);
    // A click from the keyboard (Enter, Space) has no detail: focus goes into the sub-bubble.
    b.addEventListener('click', (event: MouseEvent) =>
      this.#toggle(this.#open === entry.id ? null : entry.id, event.detail === 0),
    );
    this.#chips.set(entry.id, b);
    return b;
  }

  #button(id: string, label: string, face: Face): HTMLButtonElement {
    const b = this.#doc.createElement('button');
    b.type = 'button';
    b.className = 'devella-bb';
    b.setAttribute('data-id', id);
    // The bubble's word faces (a font, a size) are values: the label names the button.
    b.setAttribute('aria-label', label);
    b.setAttribute('data-tip', label);
    b.append(this.#face(face));
    if ('color' in face) b.className += ' devella-bb-swatch';
    return b;
  }

  #face(face: Face): Element {
    return faceElement(this.#doc, face);
  }

  #picker(entry: BarPicker): HTMLElement {
    return pickerElement(this.#doc, entry);
  }
}
