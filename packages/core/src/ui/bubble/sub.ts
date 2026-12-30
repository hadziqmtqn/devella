// A chip's sub-bubble (the prototype's `.ebsub`): its own small bubble with an arrow pointing back
// at the chip, under the bar or above it when there is no room below (place.ts `placeSub`). It
// holds the chip's choices (a row of buttons, or the font list: one font per row with a check on
// the one in use), the free text size control, or a text field. ← → (↑ ↓ in a list), Home and End
// move between the choices. It lives inside the bar's element but out of its flow, so the bar's
// size, and with it the bar's place, never depends on it.

import type { Box } from '../../model/geometry';
import type { Bounds } from '../bounds';
import { pxStepper } from '../controls/px-stepper';
import { favoriteRowElement } from './favorites';
import { drawField } from './field';
import type { BarChip, BarChoice, BarField, BarSize, Face } from './model';
import { placeSub } from './place';

/** What a sub-bubble can hold. */
export type SubEntry = BarChip | BarSize | BarField;

export interface SubActions {
  /** Draws a face (faces.ts `faceElement`). */
  face(face: Face): Element;
  /** A choice was picked, with the keyboard or not: close the sub-bubble, then run it. */
  pick(choice: BarChoice, keyboard: boolean): void;
  /** The field applied or cancelled: close the sub-bubble. */
  done(keyboard: boolean): void;
  /** Its own state changed (Edit mode, a favourite's check): draw it again. */
  redraw(): void;
  /** The size control must stay as it is (true), or no longer (px-stepper.ts `live`). */
  live(dragging: boolean): void;
  /** Shows a short message ("Saved to favorites"). */
  notify?(text: string): void;
}

/** How long a newly saved favourite shows its check, ms (the prototype's). */
const FLASH_MS = 1800;

let subs = 0;

export class SubBubble {
  readonly element: HTMLElement;
  readonly #doc: Document;
  /** The open field's input. */
  #input: HTMLInputElement | null = null;
  /** The choice buttons, for the arrow keys. */
  #choices: HTMLButtonElement[] = [];
  /** The choices are a list (↑ ↓), not a row (← →). */
  #list = false;
  #size: { width: number; height: number } | null = null;
  #at = '';
  /** The chip whose favourites are in Edit mode (remove badges), if any. */
  #editing: string | null = null;
  /** The favourite just saved, and in which chip: it shows a check for a moment. */
  #flash: { chip: string; color: string } | null = null;
  #flashTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(doc: Document) {
    this.#doc = doc;
    subs += 1;
    const el = doc.createElement('div');
    el.className = 'devella-bar-sub';
    el.id = `devella-sub-${subs}`;
    el.hidden = true;
    el.addEventListener('keydown', (event: KeyboardEvent) => this.#arrows(event));
    // One tab stop: the choice that has, or last had, the focus.
    el.addEventListener('focusin', (event: FocusEvent) => {
      const on = event.target as HTMLButtonElement;
      if (this.#choices.includes(on)) for (const b of this.#choices) b.tabIndex = b === on ? 0 : -1;
    });
    this.element = el;
  }

  get id(): string {
    return this.element.id;
  }

  /** Fills it with `entry`'s choices, control or field, and shows it. */
  draw(entry: SubEntry, actions: SubActions): void {
    const el = this.element;
    this.#input = null;
    this.#choices = [];
    this.#size = null;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', entry.label);
    el.setAttribute('data-row', entry.id);
    if (this.#editing !== entry.id) this.#editing = null;
    if (entry.kind === 'size') {
      // − and + keep it open: the bar draws it again with it still open.
      const { labels, value, apply } = entry;
      el.replaceChildren(
        pxStepper(this.#doc, { labels, value, apply, live: actions.live, range: entry.range }),
      );
    } else if (entry.kind === 'field') {
      const field = drawField(this.#doc, entry, {
        apply: (value, keyboard) => {
          entry.apply(value);
          actions.done(keyboard);
        },
        cancel: () => {
          entry.cancel?.();
          actions.done(true);
        },
      });
      this.#input = field.input;
      el.replaceChildren(field.element);
    } else {
      el.replaceChildren(this.#choicesFor(entry, actions), ...this.#favoritesFor(entry, actions));
    }
    el.hidden = false;
  }

  /** Hides and empties it. */
  clear(): void {
    const el = this.element;
    el.hidden = true;
    el.replaceChildren();
    el.removeAttribute('data-row');
    this.#input = null;
    this.#choices = [];
    this.#size = null;
    this.#at = '';
    this.#editing = null;
  }

  // The favourites row under a colour chip's presets; its swatches join the arrow keys' choices.
  #favoritesFor(chip: BarChip, actions: SubActions): HTMLElement[] {
    const row = chip.favorites;
    if (!row) return [];
    if (row.choices.length === 0 && this.#editing === chip.id) this.#editing = null;
    const editing = this.#editing === chip.id;
    const flash = this.#flash?.chip === chip.id ? this.#flash.color : null;
    const drawn = favoriteRowElement(this.#doc, row, {
      editing,
      flash,
      face: actions.face,
      pick: (choice, keyboard) => actions.pick(choice, keyboard),
      remove: (color) => row.remove(color),
      toggleEdit: () => {
        this.#editing = editing ? null : chip.id;
        actions.redraw();
      },
      save: (color) => {
        const added = row.save(color);
        this.#editing = null;
        actions.notify?.(added ? row.labels.saved : row.labels.already);
        this.#flash = { chip: chip.id, color: color.toLowerCase() };
        clearTimeout(this.#flashTimer);
        this.#flashTimer = setTimeout(() => {
          this.#flash = null;
          if (this.element.getAttribute('data-row') === chip.id) actions.redraw();
        }, FLASH_MS);
        actions.redraw();
      },
    });
    for (const b of drawn.swatches) b.tabIndex = -1;
    this.#choices.push(...drawn.swatches);
    return [drawn.element];
  }

  /**
   * Places it for a bar at `origin` (px from the editor's top-left corner) whose main row is
   * `parent`, with its arrow at `chip`.
   */
  place(parent: Box, chip: { x: number; width: number }, host: Bounds): void {
    const el = this.element;
    if (el.hidden) return;
    this.#size ??= { width: el.offsetWidth ?? 0, height: el.offsetHeight ?? 0 };
    const at = placeSub({ parent, chip, size: this.#size, host });
    // Left and top count from the bar, which holds it.
    const key = `${at.x - parent.x},${at.y - parent.y},${at.arrow},${at.up}`;
    if (key === this.#at) return;
    this.#at = key;
    el.style.left = `${at.x - parent.x}px`;
    el.style.top = `${at.y - parent.y}px`;
    el.style.setProperty('--devella-arrow', `${at.arrow}px`);
    if (at.up) el.setAttribute('data-up', '');
    else el.removeAttribute('data-up');
  }

  /** Focuses where the keyboard starts: the field, the choice in use (or the first), the control. */
  focus(): void {
    if (this.#input) {
      this.#input.focus({ preventScroll: true });
      return;
    }
    const start =
      this.#choices.find((b) => b.tabIndex === 0) ??
      (this.element.querySelector?.('input, button') as HTMLElement | null);
    start?.focus({ preventScroll: true });
  }

  #choicesFor(chip: BarChip, actions: SubActions): HTMLElement {
    const box = this.#doc.createElement('div');
    this.#list = chip.list === true;
    box.className = chip.list ? 'devella-sub-list' : 'devella-sub-row';
    if (chip.list) {
      box.setAttribute('role', 'listbox');
      box.setAttribute('aria-label', chip.label);
    }
    const current = Math.max(
      0,
      chip.choices.findIndex((c) => c.checked),
    );
    this.#choices = chip.choices.map((choice, i) => {
      const b = this.#doc.createElement('button');
      b.type = 'button';
      b.className = 'devella-bb devella-bb-choice';
      b.setAttribute('data-id', choice.id);
      b.setAttribute('aria-label', choice.label);
      if (chip.list) {
        b.setAttribute('role', 'option');
        b.setAttribute('aria-selected', String(choice.checked));
      } else {
        b.setAttribute('aria-pressed', String(choice.checked));
        b.setAttribute('data-tip', choice.label);
      }
      // One tab stop; the arrow keys move between them.
      b.tabIndex = i === current ? 0 : -1;
      b.append(actions.face(choice.face));
      if ('color' in choice.face) b.className += ' devella-bb-swatch';
      b.addEventListener('click', (event) => actions.pick(choice, event.detail === 0));
      return b;
    });
    box.append(...this.#choices);
    return box;
  }

  #arrows(event: KeyboardEvent): void {
    const buttons = this.#choices;
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    if (at < 0) return;
    const list = this.#list;
    const back = list ? 'ArrowUp' : 'ArrowLeft';
    const next = list ? 'ArrowDown' : 'ArrowRight';
    let to = -1;
    if (event.key === back) to = (at - 1 + buttons.length) % buttons.length;
    else if (event.key === next) to = (at + 1) % buttons.length;
    else if (event.key === 'Home') to = 0;
    else if (event.key === 'End') to = buttons.length - 1;
    else if (event.key.startsWith('Arrow')) {
      // The other arrows are not a nudge of the selection either.
      event.stopPropagation();
      event.preventDefault();
      return;
    } else return;
    event.preventDefault();
    event.stopPropagation();
    buttons[to]?.focus({ preventScroll: true });
  }
}
