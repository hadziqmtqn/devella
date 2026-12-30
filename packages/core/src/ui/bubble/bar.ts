// Draws bar entries (model.ts): the bubble's and the strip's row of buttons, and the sub-bubble
// (sub.ts) a chip or field opens, anchored to it. A choice runs and closes the sub-bubble; the
// text size control keeps it open (controls/px-stepper.ts). Esc closes it and hands the keyboard
// back to its chip; a press outside the bar closes it too. Opening, switching or closing one never
// draws the main row again, so the bar keeps its size and its place. Presses don't take focus from
// the canvas (except the picker and the fields, which need it), so keys still reach the editor. A
// button the keyboard moved to keeps the focus when the bar is drawn again (controls/hold-focus.ts);
// one that goes with its sub-bubble hands it to the chip.

import type { Bounds } from '../bounds';
import { type HeldFocus, holdFocus, isHeldEnter, isOff } from '../controls/hold-focus';
import { applyBefore, applyTypedIn, TYPED, watchTyping } from '../controls/typing';
import { hasFocus } from '../focus';
import { faceElement, pickerElement } from './faces';
import type { BarEntry, BarPicker, Face } from './model';
import { SubBubble, type SubEntry } from './sub';

export interface QuickBarOptions {
  className: string;
  label: string;
  /**
   * Hands the keyboard back to the canvas (or the text being typed): Esc with no row open, or the
   * focus was on something in the bar that is gone.
   */
  escape(): void;
  /** The bar was drawn again, so its size may have changed. */
  drawn(): void;
  /** Shows a short message ("Saved to favorites"). Without it, none shows. */
  notify?(text: string): void;
}

export class QuickBar {
  readonly element: HTMLElement;
  readonly #doc: Document;
  readonly #main: HTMLElement;
  readonly #sub: SubBubble;
  readonly #escape: () => void;
  readonly #drawn: () => void;
  readonly #notify: ((text: string) => void) | undefined;
  #entries: readonly BarEntry[] = [];
  /** What the entries are about (the selection, the tool), and those drawn last. */
  #subject = '';
  #drawnSubject = '';
  #open: string | null = null;
  /** The chips and fields of the main row, by id. */
  readonly #chips = new Map<string, HTMLElement>();
  /** Where the owner put the bar, and the editor's size, for placing the sub-bubble. */
  #at: { x: number; y: number } | null = null;
  #host: Bounds | null = null;
  /** The main row's size and the open chip's place in it, measured once per draw. */
  #measured: { width: number; height: number; chipX: number; chipWidth: number } | null = null;
  /** The size control must stay as it is: its slider is dragged, or the focus is leaving its field. */
  #live = false;
  /** Entries came in while it had to: draw them when that is over. */
  #stale = false;
  /** Stops closing the sub-bubble on a press outside the bar; set while one is open. */
  #outside: (() => void) | null = null;
  /** The slider or picker that has the focus because it was pressed, not from the keyboard. */
  #pressed: Element | null = null;

  constructor(doc: Document, options: QuickBarOptions) {
    this.#doc = doc;
    this.#escape = () => options.escape();
    this.#drawn = options.drawn;
    this.#notify = options.notify;
    const el = doc.createElement('div');
    el.className = `devella-bar ${options.className}`;
    el.setAttribute('role', 'toolbar');
    el.setAttribute('aria-label', options.label);
    el.hidden = true;
    this.#main = doc.createElement('div');
    this.#main.className = 'devella-bar-main';
    this.#main.setAttribute('data-row', 'main');
    this.#sub = new SubBubble(doc);
    el.append(this.#main, this.#sub.element);
    watchTyping(el);
    const keepFocus = (event: Event) => {
      const target = event.target as Element | null;
      const control = target?.closest?.('input, .devella-bb-picker');
      if (!control) event.preventDefault();
      else if (!control.matches(TYPED)) this.#pressed = control.querySelector('input') ?? control;
    };
    el.addEventListener('pointerdown', keepFocus);
    el.addEventListener('mousedown', keepFocus);
    el.addEventListener('click', (event) => applyBefore(event, el), true);
    // Before a field in the bar sees it: Enter held down on the chip that opened it is not its.
    const keys = (event: KeyboardEvent) => {
      this.#pressed = null;
      if (!isHeldEnter(event)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    el.addEventListener('keydown', keys, true);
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
      const open = this.#open;
      if (open !== null) {
        this.#toggle(null, true);
        this.#chips.get(open)?.focus({ preventScroll: true });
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
   * is dragged, the bar is drawn once the drag ends. With entries about another `subject` (another
   * selection or tool) only the same control keeps the focus: what is in its place there can be
   * anything, such as Delete.
   */
  set(entries: readonly BarEntry[], subject = ''): void {
    this.#entries = entries;
    this.#subject = subject;
    if (this.#open !== null && !this.#find(this.#open)) this.#setOpen(null);
    if (this.#live) {
      this.#stale = true;
      return;
    }
    this.#render();
  }

  /** Closes the open sub-bubble; a size half typed in it is dropped. */
  close(): void {
    if (this.#open !== null) this.#show(null);
  }

  /** Hides the bar and closes its sub-bubble; a focus in it goes back to the canvas. */
  hide(): void {
    if (this.element.hidden) return;
    // First: a size that was typed applies when its field loses the focus.
    if (hasFocus(this.element)) this.#escape();
    this.close();
    this.element.hidden = true;
  }

  /** Opens the sub-bubble of chip or field `id` (its input focused), if the bar has it. */
  openRow(id: string): void {
    if (this.#find(id)) this.#toggle(id);
  }

  /**
   * The owner placed the bar at `at` (px from the editor's top-left corner) in an editor of size
   * `host`: the open sub-bubble goes under or over it.
   */
  moved(at: { x: number; y: number }, host: Bounds): void {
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

  // The user opens or closes a sub-bubble. The keyboard goes on in it, or back on its chip; with the
  // mouse the keys go to the canvas when what had the focus is gone, as after a press in the toolbar.
  #toggle(id: string | null, keyboard = false): void {
    if (hasFocus(this.#sub.element)) {
      applyTypedIn(this.#sub.element);
      if (!keyboard) this.#escape();
    }
    this.#show(id);
    if (id === null) return;
    if (keyboard || this.#find(id)?.kind === 'field') this.#sub.focus();
  }

  // Shows the sub-bubble of `id`, or none, without drawing the main row again, so the bar keeps its
  // size.
  #show(id: string | null): void {
    this.#keepFocus(() => {
      this.#setOpen(id);
      this.#drawSub();
    });
  }

  // Runs `draw`, which draws buttons again, and hands the focus on if one of them had it.
  #keepFocus(draw: () => void, same = true): void {
    const held = holdFocus(this.element);
    draw();
    if (!held) return;
    const control = this.#heir(held, same);
    if (control) held.give(control, same);
    else this.#escape();
  }

  // What gets the focus of `held` now: its control, or the chip of a sub-bubble that closed. None
  // when neither is there, or when it was the mouse's: after a drag of the slider Space + drag pans.
  #heir(held: HeldFocus, same: boolean): HTMLElement | null {
    if (held.control === this.#pressed) return null;
    return held.find(same) ?? this.#chips.get(held.row) ?? null;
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
    const same = this.#subject === this.#drawnSubject;
    this.#drawnSubject = this.#subject;
    this.#keepFocus(() => {
      this.#chips.clear();
      this.#main.replaceChildren(...this.#entries.map((entry) => this.#entry(entry)));
      this.#measured = null;
      this.#drawSub();
    }, same);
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
      pick: (choice, keyboard) => {
        this.#toggle(null, keyboard);
        choice.run();
        this.#render();
      },
      done: (keyboard) => {
        this.#toggle(null, keyboard);
        this.#render();
      },
      redraw: () => this.#keepFocus(() => this.#drawSub()),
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
      b.addEventListener('click', () => {
        if (!isOff(b)) entry.run();
      });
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
