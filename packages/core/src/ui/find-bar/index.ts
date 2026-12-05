// The find bar (spec, Navigasi): Ctrl/Cmd + F (shortcuts/navigation.ts) opens it under the
// toolbar. Typing finds every occurrence and centres the first; Enter or Down goes to the next,
// Shift + Enter or Up to the previous (both wrap round); the count shows "2 / 7 · Page 3". Esc
// closes it and the highlights go. Uses only the public editor API (`find`, `showFindHit`,
// `clearFind`); `ui: { find: false }` leaves it out and the browser's find keeps the key.

import type { Editor } from '../../api';
import type { FindHit } from '../../find/api';
import type { Translate } from '../../i18n';
import { navAction } from '../../shortcuts/navigation';
import { icon } from '../toolbar/icons';

export { FIND_STYLE } from './style';

/**
 * Puts the find bar in `root` and listens for its key on `keys` (the editor's container).
 * Returns a function that removes it.
 */
export function mountFindBar(
  root: HTMLElement,
  keys: HTMLElement,
  editor: Editor,
  t: Translate,
): () => void {
  const bar = new FindBar(root, editor, t);
  const onKey = (event: KeyboardEvent) => {
    if (event.isComposing || navAction(event) !== 'find') return;
    event.preventDefault(); // not the browser's find
    event.stopPropagation();
    bar.open();
  };
  // Capture: the key opens the bar while typing in a block too.
  keys.addEventListener('keydown', onKey as EventListener, true);
  return () => {
    keys.removeEventListener('keydown', onKey as EventListener, true);
    bar.destroy();
  };
}

class FindBar {
  readonly #editor: Editor;
  readonly #t: Translate;
  readonly #bar: HTMLElement;
  readonly #input: HTMLInputElement;
  readonly #count: HTMLElement;
  readonly #offChange: () => void;
  #hits: readonly FindHit[] = [];
  #index = -1;

  constructor(root: HTMLElement, editor: Editor, t: Translate) {
    this.#editor = editor;
    this.#t = t;
    const doc = root.ownerDocument;
    const bar = doc.createElement('div');
    bar.className = 'devella-find';
    bar.setAttribute('role', 'search');
    bar.hidden = true;
    const input = doc.createElement('input');
    input.type = 'text';
    input.setAttribute('aria-label', t('find.label'));
    input.placeholder = t('find.label');
    input.spellcheck = false;
    input.autocomplete = 'off';
    const count = doc.createElement('span');
    count.className = 'devella-find-count';
    count.setAttribute('aria-live', 'polite');
    const button = (name: 'up' | 'down' | 'close', label: string, run: () => void) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', label);
      b.setAttribute('data-tip', label);
      b.setAttribute('data-find-action', name);
      b.append(icon(doc, name));
      b.addEventListener('click', run);
      return b;
    };
    bar.append(
      icon(doc, 'search'),
      input,
      count,
      button('up', t('find.previous'), () => this.#step(-1)),
      button('down', t('find.next'), () => this.#step(1)),
      button('close', t('find.close'), () => this.close()),
    );
    root.append(bar);
    this.#bar = bar;
    this.#input = input;
    this.#count = count;

    input.addEventListener('input', () => this.#search(true));
    bar.addEventListener('keydown', (event) => this.#key(event));
    // An edit while the bar is open: the hits follow the document, the active one stays.
    this.#offChange = editor.on('change', () => {
      if (!bar.hidden && input.value) this.#search(false);
    });
  }

  open(): void {
    const wasOpen = !this.#bar.hidden;
    this.#bar.hidden = false;
    this.#input.focus({ preventScroll: true });
    this.#input.select();
    if (!wasOpen && this.#input.value) this.#search(false);
  }

  close(): void {
    if (this.#bar.hidden) return;
    this.#bar.hidden = true;
    this.#hits = [];
    this.#index = -1;
    this.#editor.clearFind();
    this.#editor.focus();
  }

  destroy(): void {
    this.#offChange();
    this.#bar.remove();
  }

  // `fresh`: the words changed, so the first hit is shown; else the active one is kept.
  #search(fresh: boolean): void {
    this.#hits = this.#editor.find(this.#input.value);
    const n = this.#hits.length;
    if (fresh) {
      this.#index = n ? 0 : -1;
      if (n) this.#editor.showFindHit(0);
    } else {
      this.#index = Math.min(this.#index, n - 1);
      if (this.#index < 0 && n) {
        this.#index = 0;
        this.#editor.showFindHit(0);
      }
    }
    this.#showCount();
  }

  #step(by: number): void {
    const n = this.#hits.length;
    if (!n) return;
    this.#index = (((this.#index + by) % n) + n) % n;
    this.#editor.showFindHit(this.#index);
    this.#showCount();
  }

  #showCount(): void {
    const t = this.#t;
    const hit = this.#hits[this.#index];
    let text = '';
    if (!this.#input.value.trim()) text = '';
    else if (!hit) text = t('find.none');
    else {
      const sheet = this.#editor.getDocument().sheets.find((s) => s.id === hit.sheetId);
      text = t('find.count', {
        current: this.#index + 1,
        total: this.#hits.length,
        page: sheet ? sheet.name : t('find.canvas'),
      });
    }
    if (this.#count.textContent !== text) this.#count.textContent = text;
  }

  #key(event: KeyboardEvent): void {
    const { key } = event;
    if (event.isComposing) return;
    if (key === 'Escape') {
      event.preventDefault();
      this.close();
    } else if (event.target === this.#input && (key === 'Enter' || key === 'ArrowDown')) {
      event.preventDefault();
      this.#step(key === 'Enter' && event.shiftKey ? -1 : 1);
    } else if (event.target === this.#input && key === 'ArrowUp') {
      event.preventDefault();
      this.#step(-1);
    }
    // Nothing typed here reaches the canvas's shortcuts.
    event.stopPropagation();
  }
}
