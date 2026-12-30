// The Canvas background popover (the prototype's `bgPop`), opened from the zoom bar: the canvas
// pattern as four tiles drawn in the canvas's colour, and its colours (Automatic, which follows
// the theme, first), the current ones marked. A choice applies at once (`editor.setCanvas`, one
// undo step) and the popover stays open; Esc (wherever focus is) or a press outside closes it.
// What it holds is made once: a change of the document only moves the marks and recolours the
// tiles, so the button that has the keyboard focus stays, and the focus with it.

import type { Editor } from '../../api';
import { luminance } from '../../color/parse';
import type { Translate } from '../../i18n';
import type { Document } from '../../model';
import { CANVAS_COLORS } from '../../pages';
import { DESK_THEME } from '../../render/desk';
import { colorChoices, templateChoices } from '../context-menu/items/paper';

/** A pattern or a colour to choose. */
interface BackgroundChoice {
  readonly button: HTMLButtonElement;
  isCurrent(canvas: Document['canvas']): boolean;
}

export class BackgroundPopover {
  readonly #editor: Editor;
  readonly #t: Translate;
  readonly #button: HTMLButtonElement;
  readonly #pop: HTMLElement;
  readonly #win: Window | null;
  readonly #off: () => void;
  /** The pattern tiles, made with the choices when it opens for the first time. */
  #tiles: HTMLElement | null = null;
  #choices: readonly BackgroundChoice[] = [];
  #open = false;

  constructor(root: HTMLElement, button: HTMLButtonElement, editor: Editor, t: Translate) {
    this.#editor = editor;
    this.#t = t;
    this.#button = button;
    const doc = root.ownerDocument;
    this.#win = doc.defaultView;
    const pop = doc.createElement('div');
    pop.className = 'devella-bg';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', t('zoom.background'));
    pop.hidden = true;
    // Keys typed in it stay in it (not tool keys on the canvas).
    pop.addEventListener('keydown', (event: KeyboardEvent) => event.stopPropagation());
    root.append(pop);
    this.#pop = pop;
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => (this.#open ? this.close(false) : this.open()));
    this.#off = editor.on('change', () => {
      if (this.#open) this.#update();
    });
  }

  get isOpen(): boolean {
    return this.#open;
  }

  /** The popover, beside the zoom bar and not in it. */
  get element(): HTMLElement {
    return this.#pop;
  }

  open(): void {
    if (this.#open) return;
    this.#open = true;
    if (!this.#tiles) this.#build();
    this.#update();
    this.#pop.hidden = false;
    // The browser keeps how far it was scrolled when it closed (it scrolls in a low editor).
    this.#pop.scrollTop = 0;
    this.#button.setAttribute('aria-pressed', 'true');
    this.#win?.addEventListener('pointerdown', this.#outside, true);
    this.#win?.addEventListener('keydown', this.#escape, true);
    this.#pop.querySelector?.<HTMLElement>('[aria-pressed="true"]')?.focus?.();
  }

  close(refocus: boolean): void {
    if (!this.#open) return;
    this.#open = false;
    this.#pop.hidden = true;
    this.#button.setAttribute('aria-pressed', 'false');
    this.#win?.removeEventListener('pointerdown', this.#outside, true);
    this.#win?.removeEventListener('keydown', this.#escape, true);
    if (refocus) this.#button.focus?.();
  }

  destroy(): void {
    this.close(false);
    this.#off();
    this.#pop.remove();
  }

  // Esc closes it wherever focus is: Safari does not focus a button that is clicked.
  readonly #escape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.close(true);
  };

  readonly #outside = (event: PointerEvent) => {
    const path = event.composedPath?.() ?? [];
    if (path.includes(this.#pop) || path.includes(this.#button)) return;
    this.close(false);
  };

  /** Marks the choices in use, and draws the tiles in the canvas's colour. */
  #update(): void {
    const { canvas } = this.#editor.getDocument();
    for (const { button, isCurrent } of this.#choices) {
      button.setAttribute('aria-pressed', String(isCurrent(canvas)));
    }
    const fill = canvas.color ?? DESK_THEME[this.#editor.getResolvedTheme()].desk;
    // Lines that show on it.
    const dark = (luminance(fill) ?? 1) < 0.2;
    const lines = dark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(43, 40, 64, 0.24)';
    this.#tiles?.style?.setProperty?.('--bg', fill);
    this.#tiles?.style?.setProperty?.('--ln', lines);
  }

  #build(): void {
    const t = this.#t;
    const editor = this.#editor;
    const doc = this.#pop.ownerDocument;
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string) => {
      const el = doc.createElement(tag);
      el.className = className;
      return el;
    };
    const choices: BackgroundChoice[] = [];
    const choice = (
      className: string,
      label: string,
      isCurrent: BackgroundChoice['isCurrent'],
      run: () => void,
    ) => {
      const button = make('button', className);
      button.type = 'button';
      button.setAttribute('aria-label', label);
      button.addEventListener('click', run);
      choices.push({ button, isCurrent });
      return button;
    };

    const title = make('span', 'devella-bg-title');
    title.textContent = t('zoom.background');
    const tiles = make('div', 'devella-bg-tiles');
    for (const { value, label } of templateChoices(t)) {
      const tile = choice(
        'devella-bg-tile',
        label,
        (canvas) => canvas.template === value,
        () => editor.setCanvas({ template: value }),
      );
      tile.setAttribute('data-template', value);
      const thumb = make('span', 'devella-bg-thumb');
      thumb.setAttribute('data-template', value);
      const name = make('span', '');
      name.textContent = label;
      tile.append(thumb, name);
      tiles.append(tile);
    }
    const sub = make('div', 'devella-bg-sub');
    sub.textContent = t('zoom.backgroundColor');
    const colors = make('div', 'devella-bg-colors');
    const auto = choice(
      'devella-bg-swatch',
      t('zoom.backgroundAuto'),
      (canvas) => canvas.color === null,
      () => editor.setCanvas({ color: null }),
    );
    auto.setAttribute('data-auto', '');
    auto.setAttribute('data-tip', t('zoom.backgroundAuto'));
    colors.append(auto);
    for (const { value, label, swatch: face } of colorChoices(t, CANVAS_COLORS)) {
      const swatch = choice(
        'devella-bg-swatch',
        label,
        (canvas) => canvas.color?.toLowerCase() === value,
        () => editor.setCanvas({ color: value }),
      );
      swatch.setAttribute('data-color', value);
      swatch.setAttribute('data-tip', label);
      swatch.style?.setProperty?.('--c', face ?? value);
      colors.append(swatch);
    }
    this.#tiles = tiles;
    this.#choices = choices;
    this.#pop.replaceChildren(title, tiles, sub, colors);
  }
}
