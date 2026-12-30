// Draws the settings panel: a head with the title, the pin and the close button, then its sections
// (model.ts), each row a label over its buttons. Presses don't take focus from the canvas (except
// the colour picker and text fields, which need it), so keys still reach the editor. Drawing again
// keeps the focus on its control (controls/hold-focus.ts), and the scroll position while the panel
// is about the same blocks.

import { faceElement, nameButton, pickerElement } from '../bubble/faces';
import { bubbleIcon } from '../bubble/icons';
import type { BarField } from '../bubble/model';
import { holdFocus, isHeldEnter, isOff } from '../controls/hold-focus';
import { pxStepper } from '../controls/px-stepper';
import { watchTyping } from '../controls/typing';
import { icon } from '../toolbar/icons';
import type { PanelRow, PanelSection, RowEntry } from './model';
import { drawPalette } from './palette/view';

/** Row labels made so far, for unique ids across editors on the page. */
let labels = 0;

export interface PanelLabels {
  label: string;
  pin: string;
  unpin: string;
  close: string;
}

export interface PanelViewOptions {
  labels: PanelLabels;
  pin(pinned: boolean): void;
  close(): void;
  /** Esc in the panel. */
  escape(): void;
  /** The rows drawn now have no place for the focus the last ones had. */
  focusLost(): void;
}

export class PanelView {
  readonly element: HTMLElement;
  readonly #doc: Document;
  readonly #labels: PanelLabels;
  readonly #focusLost: () => void;
  readonly #title: HTMLElement;
  readonly #pin: HTMLButtonElement;
  readonly #body: HTMLElement;
  #pinned = false;
  /** A size slider is being dragged. */
  #live = false;
  /** What to draw once the drag ends. */
  #pending: [string, boolean, readonly PanelSection[], string] | null = null;
  /** What the rows drawn last are about (the selection, tool or page). */
  #subject = '';

  constructor(doc: Document, options: PanelViewOptions) {
    this.#doc = doc;
    this.#labels = options.labels;
    this.#focusLost = () => options.focusLost();
    const el = doc.createElement('aside');
    el.className = 'devella-settings';
    el.setAttribute('aria-label', options.labels.label);
    el.hidden = true;
    const head = doc.createElement('div');
    head.className = 'devella-sp-head';
    this.#title = doc.createElement('h2');
    this.#title.className = 'devella-sp-title';
    this.#pin = this.#headButton('pin', bubbleIcon(doc, 'keep'));
    this.#pin.addEventListener('click', () => options.pin(!this.#pinned));
    const close = this.#headButton('close', icon(doc, 'close'));
    close.setAttribute('aria-label', options.labels.close);
    close.setAttribute('data-tip', options.labels.close);
    close.addEventListener('click', () => options.close());
    head.append(this.#title, this.#pin, close);
    this.#body = doc.createElement('div');
    watchTyping(this.#body);
    this.#body.className = 'devella-sp-body';
    el.append(head, this.#body);
    el.addEventListener('pointerdown', (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest?.('input, .devella-bb-picker')) event.preventDefault();
    });
    el.addEventListener('keydown', (event: KeyboardEvent) => {
      if (isHeldEnter(event)) event.preventDefault();
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      options.escape();
    });
    this.element = el;
  }

  /**
   * Shows `sections` under `title`; while a size slider is dragged, once the drag ends. Rows about
   * another `subject` (another selection, tool or page) start scrolled to the top, or a long
   * panel's scroll would hide the first rows of a short one; a control that keeps the focus, such as
   * Duplicate, is then brought back into view.
   */
  render(title: string, pinned: boolean, sections: readonly PanelSection[], subject = ''): void {
    if (this.#live) {
      this.#pending = [title, pinned, sections, subject];
      return;
    }
    this.#pending = null;
    this.#title.textContent = title;
    this.#pinned = pinned;
    const label = pinned ? this.#labels.unpin : this.#labels.pin;
    this.#pin.setAttribute('aria-pressed', String(pinned));
    this.#pin.setAttribute('aria-label', label);
    this.#pin.setAttribute('data-tip', label);
    const held = holdFocus(this.#body);
    const scroll = this.#body.scrollTop;
    const same = subject === this.#subject;
    this.#subject = subject;
    this.#body.replaceChildren(...sections.map((s) => this.#section(s)));
    const control = held?.find();
    this.#body.scrollTop = same ? scroll : 0;
    if (control) held?.give(control, same);
    else if (held) this.#focusLost();
  }

  // A size slider drag started or ended; once it ends, what came in meanwhile is drawn.
  #dragging(live: boolean): void {
    this.#live = live;
    const pending = this.#pending;
    if (!live && pending) this.render(...pending);
  }

  #headButton(id: string, face: Element): HTMLButtonElement {
    const b = this.#doc.createElement('button');
    b.type = 'button';
    b.className = 'devella-sp-icon';
    b.setAttribute('data-panel', id);
    b.append(face);
    return b;
  }

  #section(section: PanelSection): HTMLElement {
    const el = this.#doc.createElement('div');
    el.className = 'devella-sp-section';
    el.setAttribute('data-section', section.id);
    for (const row of section.rows) el.append(this.#row(row));
    return el;
  }

  #row(row: PanelRow): HTMLElement {
    const doc = this.#doc;
    if (row.hint !== undefined) {
      const hint = doc.createElement('p');
      hint.className = 'devella-sp-hint';
      hint.setAttribute('data-row', row.id);
      hint.textContent = row.hint;
      return hint;
    }
    const el = doc.createElement('div');
    el.className = row.continues ? 'devella-sp-row devella-sp-row-more' : 'devella-sp-row';
    el.setAttribute('data-row', row.id);
    const items = doc.createElement('div');
    items.className = row.segmented ? 'devella-sp-items devella-sp-seg' : 'devella-sp-items';
    if (row.grid) items.className += ' devella-sp-grid';
    items.setAttribute('role', 'group');
    if (row.label) {
      const label = doc.createElement('div');
      label.className = 'devella-sp-label';
      labels += 1;
      label.id = `devella-sp-label-${labels}`;
      label.textContent = row.label;
      items.setAttribute('aria-labelledby', label.id);
      el.append(label);
    }
    if (row.palette) {
      const buttons = row.entries.filter((e) => e.kind === 'button');
      const foot = drawPalette(doc, items, buttons, row.palette, (e) => this.#entry(e));
      el.append(items);
      if (foot) el.append(foot);
      return el;
    }
    items.append(...row.entries.map((entry) => this.#entry(entry)));
    el.append(items);
    return el;
  }

  #entry(entry: RowEntry): HTMLElement {
    if (entry.kind === 'picker') return pickerElement(this.#doc, entry);
    if (entry.kind === 'field') return this.#field(entry);
    if (entry.kind === 'size') {
      const { labels, value, apply, range } = entry;
      const live = (on: boolean) => this.#dragging(on);
      return pxStepper(this.#doc, { labels, value, apply, live, range });
    }
    const b = this.#doc.createElement('button');
    b.type = 'button';
    b.className = 'devella-bb';
    if ('color' in entry.face) b.className += ' devella-bb-swatch';
    if (entry.danger) b.className += ' devella-bb-danger';
    if (entry.disabled) b.disabled = true;
    b.setAttribute('data-id', entry.id);
    nameButton(b, entry.label, entry.face);
    if (entry.pressed !== undefined) b.setAttribute('aria-pressed', String(entry.pressed));
    b.append(faceElement(this.#doc, entry.face));
    b.addEventListener('click', () => {
      if (!isOff(b)) entry.run();
    });
    return b;
  }

  #field(entry: BarField): HTMLElement {
    const input = this.#doc.createElement('input');
    input.type = 'url';
    input.className = 'devella-bar-field devella-sp-field';
    input.defaultValue = entry.value;
    input.placeholder = entry.placeholder;
    input.setAttribute('data-id', entry.id);
    input.setAttribute('aria-label', entry.label);
    input.addEventListener('keydown', (event: KeyboardEvent) => {
      event.stopPropagation(); // typing here is not an editor shortcut
      if (event.key === 'Enter') {
        event.preventDefault();
        input.defaultValue = input.value;
        entry.apply(input.value);
      } else if (event.key === 'Escape') {
        input.blur();
      }
    });
    return input;
  }
}
