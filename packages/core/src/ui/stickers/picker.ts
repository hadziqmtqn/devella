// The sticker picker (prototype): a popover by the toolbar's Insert button with the 12 built-in
// stickers and, under My stickers, the user's own (shelf.ts), each with a × to forget it. A press
// places the sticker in the middle of the screen and closes the picker; Esc, a press outside it
// (the Insert button too, whose menu opens instead) and a second open close it too. Only the public editor API: `getStickerNames`,
// `getStickerPreview`, `addSticker`, `addSavedSticker`.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { edgesOf, readBounds } from '../bounds';
import type { StickerShelf } from './shelf';

export const STICKER_PICKER_STYLE = `
.devella-stickers {
  position: absolute; z-index: 6; width: 312px; max-width: calc(100% - 16px - var(--dv-inset-x, 0px)); box-sizing: border-box;
  padding: 10px 12px 12px; border-radius: 16px;
  background: var(--dv-menu-solid); border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow-menu);
  color: var(--dv-label); font: 13px/1.3 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  animation: devella-stickers-in 0.14s ease-out;
}
.devella-stickers[hidden] { display: none; }
.devella-stickers h3 { font-size: 12px; font-weight: 600; color: var(--dv-label-2); margin: 4px 2px 8px; }
.devella-stickers-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; margin-bottom: 8px; }
.devella-sticker {
  width: 100%; aspect-ratio: 1; border: 0; border-radius: 10px; background: transparent;
  padding: 5px; margin: 0; cursor: default; color: inherit; -webkit-tap-highlight-color: transparent;
}
.devella-sticker:hover { background: var(--dv-fill); }
.devella-sticker:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 1px; }
.devella-sticker svg { width: 100%; height: 100%; display: block; pointer-events: none; }
.devella-sticker-mine { position: relative; }
.devella-sticker-remove {
  position: absolute; top: -4px; right: -4px; width: 18px; height: 18px; border-radius: 50%;
  border: 0; padding: 0; margin: 0; background: var(--dv-surface-solid); color: var(--dv-label-2);
  font: 13px/18px inherit; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2); opacity: 0;
}
.devella-sticker-mine:hover .devella-sticker-remove, .devella-sticker-remove:focus-visible { opacity: 1; }
.devella-sticker-remove:focus-visible { outline: 2px solid var(--dv-sel); }
@media (pointer: coarse) { .devella-sticker-remove { opacity: 1; } }
.devella-stickers-empty { font-size: 12px; color: var(--dv-label-2); line-height: 1.45; margin: 0 2px; }
@keyframes devella-stickers-in { from { opacity: 0; transform: translateY(4px); } }
@media (prefers-reduced-motion: reduce) { .devella-stickers { animation: none; } }
`;

/** Space between the Insert button and the picker, and around the picker in the UI, px. */
const GAP = 10;
const EDGE = 8;

export interface StickerPicker {
  /** Opens the picker by `anchor`, or closes it when it is open. */
  toggle(anchor: HTMLElement): void;
  close(): void;
  destroy(): void;
}

export function mountStickerPicker(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
  shelf: StickerShelf,
): StickerPicker {
  const doc = root.ownerDocument;
  const pop = doc.createElement('div');
  pop.className = 'devella-stickers';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', t('sticker.title'));
  pop.hidden = true;
  root.append(pop);
  let anchor: HTMLElement | null = null;
  // The first sticker button, which takes focus when the picker opens.
  let first: HTMLElement | null = null;

  const heading = (text: string) => {
    const h = doc.createElement('h3');
    h.textContent = text;
    return h;
  };
  const sticker = (label: string, svg: string, place: () => void) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'devella-sticker';
    button.setAttribute('aria-label', label);
    button.title = label;
    // Markup the editor drew itself (stickers/preview.ts): its text is escaped there.
    button.innerHTML = svg;
    first ??= button;
    button.addEventListener('click', () => {
      close();
      place();
      editor.focus();
    });
    return button;
  };

  const render = () => {
    first = null;
    const builtIn = doc.createElement('div');
    builtIn.className = 'devella-stickers-grid';
    for (const name of editor.getStickerNames()) {
      const svg = editor.getStickerPreview(name);
      if (svg) {
        builtIn.append(sticker(t(`sticker.name.${name}`), svg, () => editor.addSticker(name)));
      }
    }
    const mine = doc.createElement('div');
    mine.className = 'devella-stickers-grid';
    shelf.list().forEach((saved, i) => {
      const svg = editor.getStickerPreview(saved.data);
      if (!svg) return;
      const cell = doc.createElement('div');
      cell.className = 'devella-sticker-mine';
      cell.setAttribute('data-sticker-id', saved.id);
      const remove = doc.createElement('button');
      remove.type = 'button';
      remove.className = 'devella-sticker-remove';
      remove.setAttribute('aria-label', t('sticker.remove'));
      remove.title = t('sticker.remove');
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        shelf.remove(saved.id);
        render();
        first?.focus();
      });
      cell.append(
        sticker(t('sticker.mineItem', { index: i + 1 }), svg, () => {
          editor.addSavedSticker(saved.data);
        }),
        remove,
      );
      mine.append(cell);
    });
    const parts: Node[] = [heading(t('sticker.title')), builtIn, heading(t('sticker.mine'))];
    if (mine.childElementCount > 0) parts.push(mine);
    else {
      const empty = doc.createElement('p');
      empty.className = 'devella-stickers-empty';
      empty.textContent = t('sticker.empty');
      parts.push(empty);
    }
    pop.replaceChildren(...parts);
  };

  // Under the Insert button, or above it when there is no room; kept inside the UI.
  const place = (at: HTMLElement) => {
    // Not laid out (no layout engine): left where the stylesheet puts it.
    if (typeof root.getBoundingClientRect !== 'function') return;
    const box = root.getBoundingClientRect();
    const a = at.getBoundingClientRect();
    const edges = edgesOf(readBounds(root));
    const minX = edges.left + EDGE;
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const left = Math.min(
      Math.max(minX, a.left - box.left + a.width / 2 - w / 2),
      Math.max(minX, edges.right - w - EDGE),
    );
    let top = a.bottom - box.top + GAP;
    if (top + h > edges.bottom - EDGE) top = Math.max(edges.top + EDGE, a.top - box.top - GAP - h);
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  };

  // Inside a shadow root the window sees the host as the target: the path says where it was.
  const outside = (event: Event) => {
    if (event.composedPath().includes(pop)) return;
    close();
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    const back = anchor;
    close();
    back?.focus();
  };

  function close(): void {
    if (pop.hidden) return;
    pop.hidden = true;
    anchor = null;
    doc.defaultView?.removeEventListener('pointerdown', outside, true);
    pop.removeEventListener('keydown', keys);
  }

  return {
    toggle(at) {
      if (!pop.hidden) {
        close();
        return;
      }
      anchor = at;
      render();
      pop.hidden = false;
      place(at);
      doc.defaultView?.addEventListener('pointerdown', outside, true);
      pop.addEventListener('keydown', keys);
      first?.focus?.({ preventScroll: true });
    },
    close,
    destroy() {
      close();
      pop.remove();
    },
  };
}
