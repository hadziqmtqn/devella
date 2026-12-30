// Draws a colour row's palette parts (row.ts): the swatches on one line with the Show all colors
// arrow at its end, and, unfolded, the swatches wrapped and a footer of "+" (the browser's colour
// picker), a word, and Edit / Done. In Edit mode each favourite has a red minus and pressing it
// removes it; presets never do.

import type { BarButton } from '../../bubble/model';
import type { PanelPalette } from '../model';

const CHEVRON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * Fills `items` (the row's group) with `entries`, drawn by `button`, and the arrow; returns the
 * footer to put under it when the row is unfolded.
 */
export function drawPalette(
  doc: Document,
  items: HTMLElement,
  entries: readonly BarButton[],
  palette: PanelPalette,
  button: (entry: BarButton) => HTMLElement,
): HTMLElement | null {
  items.className += palette.open ? ' devella-sp-swrow devella-sp-swrow-open' : ' devella-sp-swrow';
  for (const entry of entries) {
    const color = palette.favorites.get(entry.id);
    if (palette.editing && color !== undefined) {
      const name = palette.labels.remove.get(entry.id) ?? entry.label;
      // An id of its own: once removed, the colour can stay in the row as a swatch to choose.
      const id = `remove-${entry.id}`;
      const b = button({ ...entry, id, label: name, run: () => palette.remove(color) });
      b.removeAttribute('aria-pressed');
      b.className += ' devella-sp-fav';
      const badge = doc.createElement('span');
      badge.className = 'devella-fav-badge devella-fav-del';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = '−';
      b.append(badge);
      items.append(b);
    } else {
      items.append(button(entry));
    }
  }
  // Always there, even when every colour fits: unfolding is how "+" and favourites are reached.
  {
    const toggle = doc.createElement('button');
    toggle.type = 'button';
    toggle.className = 'devella-sp-swtoggle';
    toggle.setAttribute('data-id', 'colors-toggle');
    const label = palette.open ? palette.labels.fewer : palette.labels.more;
    toggle.setAttribute('aria-label', label);
    toggle.setAttribute('data-tip', label);
    toggle.setAttribute('aria-expanded', String(palette.open));
    toggle.innerHTML = CHEVRON;
    toggle.addEventListener('click', () => palette.toggle());
    items.append(toggle);
  }
  return palette.open ? footer(doc, palette) : null;
}

function footer(doc: Document, palette: PanelPalette): HTMLElement {
  const el = doc.createElement('div');
  el.className = 'devella-sp-swfoot';
  const add = doc.createElement('label');
  add.className = 'devella-bb devella-bb-swatch devella-bb-picker devella-fav-add';
  add.setAttribute('data-id', 'fav-add');
  add.setAttribute('data-tip', palette.labels.add);
  const dot = doc.createElement('span');
  dot.className = 'devella-dot devella-dot-add';
  dot.setAttribute('aria-hidden', 'true');
  const input = doc.createElement('input');
  input.type = 'color';
  input.value = palette.value;
  input.setAttribute('aria-label', palette.labels.add);
  input.addEventListener('change', () => palette.save(input.value));
  add.append(dot, input);
  const text = doc.createElement('span');
  text.className = 'devella-sp-swfoot-text';
  const any = palette.favorites.size > 0 || palette.labels.remove.size > 0;
  text.textContent = any ? palette.labels.title : palette.labels.add;
  el.append(add, text);
  if (palette.favorites.size > 0) {
    const edit = doc.createElement('button');
    edit.type = 'button';
    edit.className = 'devella-fav-edit';
    edit.setAttribute('data-id', 'fav-edit');
    edit.setAttribute('aria-pressed', String(palette.editing));
    edit.textContent = palette.editing ? palette.labels.done : palette.labels.edit;
    edit.addEventListener('click', () => palette.setEditing(!palette.editing));
    el.append(edit);
  }
  return el;
}
