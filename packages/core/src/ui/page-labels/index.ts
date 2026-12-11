// Page names on the canvas (the prototype's `.sheet-label`): each page's name above its top-left
// corner, the same size at any zoom. With the select tool a press on a name selects the page and
// opens its settings, a drag moves it, a double click renames it (gestures.ts, rename.ts). The page
// the settings panel shows is marked: its name turns blue and a blue outline goes around the paper.
// On screen only: exports never draw them, and reading mode hides them with the rest of the UI.
// Uses only the public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { sheetBox } from '../../pages';
import { bindLabel } from './gestures';
import { renamePage } from './rename';

export { PAGE_LABEL_STYLE } from './style';

/** Screen px from the page's top-left corner to the name's box (baseline 9 px above the paper). */
const LABEL_OFFSET = { x: -4, y: -26 };
/** Screen px between the paper and the outline of the shown page. */
const OUTLINE_GAP = 3;

export interface PageLabelHooks {
  /** A name was pressed: show the page's settings. */
  select(sheet: string): void;
  /** The page the settings show, and changes of it. */
  shown(): string | null;
  onShown(listener: () => void): () => void;
}

/** Puts the page names in `root`. Returns a function that removes them. */
export function mountPageLabels(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
  hooks: PageLabelHooks,
): () => void {
  const doc = root.ownerDocument;
  const layer = doc.createElement('div');
  layer.className = 'devella-page-labels';
  const outline = doc.createElement('div');
  outline.className = 'devella-page-outline';
  outline.hidden = true;
  layer.append(outline);
  root.append(layer);

  const labels = new Map<string, { el: HTMLElement; name: string; off: () => void }>();
  let renaming = false;
  const actions = {
    select: (sheet: string) => {
      if (editor.getSelection().length > 0) editor.setSelection([]);
      hooks.select(sheet);
    },
    rename: (label: HTMLElement, sheet: string, keyboard: boolean) => {
      if (renaming) return;
      renaming = true;
      renamePage(label, sheet, editor, t, keyboard, () => {
        renaming = false;
      });
    },
  };

  const place = () => {
    const document = editor.getDocument();
    const { x: vx, y: vy, zoom } = editor.getViewport();
    const shown = hooks.shown();
    const seen = new Set<string>();
    outline.hidden = true;
    for (const sheet of document.sheets) {
      seen.add(sheet.id);
      let entry = labels.get(sheet.id);
      if (!entry) {
        const el = doc.createElement('div');
        el.className = 'devella-page-label';
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.setAttribute('data-sheet', sheet.id);
        entry = { el, name: '', off: bindLabel(el, sheet.id, editor, actions) };
        labels.set(sheet.id, entry);
        layer.append(el);
      }
      if (entry.name !== sheet.name) {
        entry.name = sheet.name;
        entry.el.textContent = sheet.name;
        entry.el.setAttribute('aria-label', t('pageLabel.label', { name: sheet.name }));
      }
      const box = sheetBox(document, sheet);
      const sx = box.x * zoom + vx;
      const sy = box.y * zoom + vy;
      entry.el.style.transform = `translate(${sx + LABEL_OFFSET.x}px, ${sy + LABEL_OFFSET.y}px)`;
      const on = sheet.id === shown;
      entry.el.setAttribute('aria-pressed', String(on));
      if (on) {
        const gap = OUTLINE_GAP + 0.75;
        outline.hidden = false;
        outline.style.transform = `translate(${sx - gap}px, ${sy - gap}px)`;
        outline.style.width = `${box.width * zoom + gap * 2}px`;
        outline.style.height = `${box.height * zoom + gap * 2}px`;
      }
    }
    for (const [id, entry] of labels) {
      if (seen.has(id)) continue;
      entry.off();
      entry.el.remove();
      labels.delete(id);
    }
  };
  // Names take presses with the select tool only; other tools draw over them.
  const tool = () => {
    if (editor.getTool() === 'select') layer.setAttribute('data-active', '');
    else layer.removeAttribute('data-active');
  };

  place();
  tool();
  const offs = [
    editor.on('viewport', place),
    editor.on('draw', place),
    editor.on('toolchange', tool),
    hooks.onShown(place),
  ];
  return () => {
    for (const off of offs) off();
    for (const entry of labels.values()) entry.off();
    layer.remove();
  };
}
