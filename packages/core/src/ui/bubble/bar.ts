// Draws bar entries (model.ts): the bubble's and the strip's row of buttons, and under it the one
// row a chip or field opened. A choice runs and closes the row; the text size row stays open
// (controls/px-stepper.ts). Esc closes it. Presses don't take
// focus from the canvas (except the picker and the link field, which need it), so keys still
// reach the editor.

import { pxStepper } from '../controls/px-stepper';
import { drawField } from './field';
import { bubbleIcon } from './icons';
import type { BarChip, BarEntry, BarField, BarPicker, BarSize, Face } from './model';

export interface QuickBarOptions {
  className: string;
  label: string;
  /** Esc with no row open: hand the keyboard back to the canvas. */
  escape(): void;
  /** The bar was drawn again, so its size may have changed. */
  drawn(): void;
}

/** What a button shows (model.ts `Face`); the settings panel draws its buttons with it too. */
export function faceElement(doc: Document, face: Face): Element {
  if ('icon' in face) return bubbleIcon(doc, face.icon);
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

/** The colour picker (the browser's own) as a rainbow dot. */
export function pickerElement(doc: Document, entry: BarPicker): HTMLElement {
  const label = doc.createElement('label');
  label.className = 'devella-bb devella-bb-swatch devella-bb-picker';
  label.setAttribute('data-id', entry.id);
  label.setAttribute('data-tip', entry.label);
  const dot = doc.createElement('span');
  dot.className = 'devella-dot devella-dot-pick';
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
  readonly #row: HTMLElement;
  readonly #drawn: () => void;
  #entries: readonly BarEntry[] = [];
  #open: string | null = null;
  /** The open field's input. */
  #input: HTMLInputElement | null = null;
  /** A size slider in the open row is being dragged. */
  #live = false;
  /** Entries came in while it was: draw them when the drag ends. */
  #stale = false;

  constructor(doc: Document, options: QuickBarOptions) {
    this.#doc = doc;
    this.#drawn = options.drawn;
    const el = doc.createElement('div');
    el.className = `devella-bar ${options.className}`;
    el.setAttribute('role', 'toolbar');
    el.setAttribute('aria-label', options.label);
    el.hidden = true;
    this.#main = doc.createElement('div');
    this.#main.className = 'devella-bar-main';
    this.#row = doc.createElement('div');
    this.#row.className = 'devella-bar-row';
    this.#row.hidden = true;
    el.append(this.#main, this.#row);
    const keepFocus = (event: Event) => {
      const target = event.target as Element | null;
      if (!target?.closest?.('input, .devella-bb-picker')) event.preventDefault();
    };
    el.addEventListener('pointerdown', keepFocus);
    el.addEventListener('mousedown', keepFocus);
    el.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (this.#open !== null) this.#toggle(null);
      else options.escape();
    });
    this.element = el;
  }

  /** The chip or field whose row is open, or null. */
  get open(): string | null {
    return this.#open;
  }

  /**
   * Shows `entries`; a row stays open while its chip is still there. While a size slider is
   * dragged, the bar is drawn once the drag ends.
   */
  set(entries: readonly BarEntry[]): void {
    this.#entries = entries;
    if (this.#open !== null && !this.#find(this.#open)) this.#open = null;
    if (this.#live) {
      this.#stale = true;
      return;
    }
    this.#render();
  }

  /** Closes the open row. */
  close(): void {
    if (this.#open !== null) this.#toggle(null);
  }

  /** Opens the row of chip or field `id` (its input focused), if the bar has it. */
  openRow(id: string): void {
    if (this.#find(id)) this.#toggle(id);
  }

  #find(id: string): BarChip | BarSize | BarField | undefined {
    return this.#entries.find(
      (e): e is BarChip | BarSize | BarField =>
        e !== 'sep' &&
        (e.kind === 'chip' || e.kind === 'size' || e.kind === 'field') &&
        e.id === id,
    );
  }

  #toggle(id: string | null): void {
    this.#open = id;
    this.#render();
    if (id !== null) this.#input?.focus();
  }

  #render(): void {
    this.#stale = false;
    this.#live = false;
    this.#main.replaceChildren(...this.#entries.map((entry) => this.#entry(entry)));
    const open = this.#open === null ? undefined : this.#find(this.#open);
    this.#row.hidden = !open;
    this.#row.replaceChildren();
    this.#input = null;
    if (open) this.#rowFor(open);
    this.#drawn();
  }

  #rowFor(open: BarChip | BarSize | BarField): void {
    this.#row.setAttribute('aria-label', open.label);
    this.#row.setAttribute('role', 'group');
    if (open.kind === 'size') {
      // − and + keep the row open: the bar is drawn again with it still open.
      const { labels, value, apply } = open;
      this.#row.append(
        pxStepper(this.#doc, {
          labels,
          value,
          apply,
          live: (dragging) => {
            this.#live = dragging;
            if (!dragging && this.#stale) this.#render();
          },
        }),
      );
    } else if (open.kind === 'field') {
      const done = () => {
        this.#open = null;
        this.#render();
      };
      const field = drawField(this.#doc, open, {
        apply: (value) => {
          open.apply(value);
          done();
        },
        cancel: () => {
          open.cancel?.();
          done();
        },
      });
      this.#input = field.input;
      this.#row.append(field.element);
    } else
      for (const choice of open.choices) {
        const b = this.#button(choice.id, choice.label, choice.face);
        b.className += ' devella-bb-choice';
        b.setAttribute('aria-pressed', String(choice.checked));
        b.addEventListener('click', () => {
          this.#open = null;
          choice.run();
          this.#render();
        });
        this.#row.append(b);
      }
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
      b.addEventListener('click', () => entry.run());
      return b;
    }
    if (entry.kind === 'field' && entry.pressed) b.setAttribute('data-on', '');
    if (entry.kind === 'chip' || entry.kind === 'size') {
      b.className += ' devella-bb-chip';
      const caret = this.#doc.createElement('span');
      caret.className = 'devella-bb-caret';
      b.append(caret);
    }
    b.setAttribute('aria-haspopup', 'true');
    b.setAttribute('aria-expanded', String(this.#open === entry.id));
    b.addEventListener('click', () => this.#toggle(this.#open === entry.id ? null : entry.id));
    return b;
  }

  #button(id: string, label: string, face: Face): HTMLButtonElement {
    const b = this.#doc.createElement('button');
    b.type = 'button';
    b.className = 'devella-bb';
    b.setAttribute('data-id', id);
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
