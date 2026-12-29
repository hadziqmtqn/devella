// The Canvas background popover (the prototype's `bgPop`), opened from the zoom bar: the canvas
// pattern as four tiles drawn in the canvas's colour, and its colours (Automatic, which follows
// the theme, first), the current ones marked. A choice applies at once (`editor.setCanvas`, one
// undo step) and the popover stays open; Esc (wherever focus is) or a press outside closes it.

import type { Editor } from '../../api';
import { luminance } from '../../color/parse';
import type { Translate } from '../../i18n';
import type { CanvasTemplate } from '../../model';
import { CANVAS_COLORS } from '../../pages';
import { DESK_THEME } from '../../render/desk';
import { colorChoices, templateChoices } from '../context-menu/items/paper';

export class BackgroundPopover {
  readonly #editor: Editor;
  readonly #t: Translate;
  readonly #button: HTMLButtonElement;
  readonly #pop: HTMLElement;
  readonly #win: Window | null;
  readonly #off: () => void;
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
      if (this.#open) this.#render();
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
    this.#render();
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

  #render(): void {
    const t = this.#t;
    const editor = this.#editor;
    const doc = this.#pop.ownerDocument;
    const { template, color } = editor.getDocument().canvas;
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string) => {
      const el = doc.createElement(tag);
      el.className = className;
      return el;
    };
    const choice = (className: string, label: string, on: boolean, run: () => void) => {
      const b = make('button', className);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', label);
      b.addEventListener('click', run);
      return b;
    };

    const title = make('span', 'devella-bg-title');
    title.textContent = t('zoom.background');
    // The tiles are drawn in the canvas's colour, with lines that show on it.
    const fill = color ?? DESK_THEME[editor.getResolvedTheme()].desk;
    const dark = (luminance(fill) ?? 1) < 0.2;
    const lines = dark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(43, 40, 64, 0.24)';
    const tiles = make('div', 'devella-bg-tiles');
    for (const option of templateChoices(t)) {
      const tile = choice('devella-bg-tile', option.label, option.value === template, () =>
        editor.setCanvas({ template: option.value as CanvasTemplate }),
      );
      tile.setAttribute('data-template', option.value);
      const thumb = make('span', 'devella-bg-thumb');
      thumb.setAttribute('data-template', option.value);
      thumb.style?.setProperty?.('--bg', fill);
      thumb.style?.setProperty?.('--ln', lines);
      const name = make('span', '');
      name.textContent = option.label;
      tile.append(thumb, name);
      tiles.append(tile);
    }
    const sub = make('div', 'devella-bg-sub');
    sub.textContent = t('zoom.backgroundColor');
    const colors = make('div', 'devella-bg-colors');
    const auto = choice('devella-bg-swatch', t('zoom.backgroundAuto'), color === null, () =>
      editor.setCanvas({ color: null }),
    );
    auto.setAttribute('data-auto', '');
    auto.setAttribute('data-tip', t('zoom.backgroundAuto'));
    colors.append(auto);
    for (const option of colorChoices(t, CANVAS_COLORS)) {
      const swatch = choice(
        'devella-bg-swatch',
        option.label,
        color !== null && color.toLowerCase() === option.value,
        () => editor.setCanvas({ color: option.value }),
      );
      swatch.setAttribute('data-color', option.value);
      swatch.setAttribute('data-tip', option.label);
      swatch.style?.setProperty?.('--c', option.swatch ?? option.value);
      colors.append(swatch);
    }
    this.#pop.replaceChildren(title, tiles, sub, colors);
  }
}
