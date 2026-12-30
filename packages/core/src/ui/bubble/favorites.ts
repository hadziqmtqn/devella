// The favourites row of a colour chip's sub-bubble (the prototype's `.eb-favs`): the saved
// colours, "+" (the browser's colour picker) to save one more, and Edit / Done, which puts a red
// minus on each favourite; pressing one then removes it. A colour just saved pops in with a green
// check for a moment. Presets never get a badge: they are not in this row.

import type { BarChoice, Face, FavoriteRow } from './model';

export interface FavoriteRowState {
  /** Edit mode: pressing a favourite removes it. */
  editing: boolean;
  /** The colour just saved, which shows a check. */
  flash: string | null;
  face(face: Face): Element;
  pick(choice: BarChoice, keyboard: boolean): void;
  remove(color: string): void;
  toggleEdit(): void;
  /** The colour picker closed on `color`. */
  save(color: string): void;
}

const CHECK =
  '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 6.3 5.2 8.4 9 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** The row, and its favourite swatches (for the arrow keys). */
export function favoriteRowElement(
  doc: Document,
  row: FavoriteRow,
  state: FavoriteRowState,
): { element: HTMLElement; swatches: HTMLButtonElement[] } {
  const box = doc.createElement('div');
  box.className = 'devella-sub-favs';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', row.labels.title);
  if (state.editing) box.setAttribute('data-editing', '');

  const swatches = row.choices.map((choice, i) => {
    const color = row.colors[i] ?? '';
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'devella-bb devella-bb-choice devella-bb-swatch devella-fav';
    b.setAttribute('data-id', choice.id);
    b.append(state.face(choice.face));
    if (state.editing) {
      const name = row.labels.remove[i] ?? choice.label;
      b.setAttribute('aria-label', name);
      b.setAttribute('data-tip', name);
      const badge = doc.createElement('span');
      badge.className = 'devella-fav-badge devella-fav-del';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = '−';
      b.append(badge);
      b.addEventListener('click', () => state.remove(color));
    } else {
      b.setAttribute('aria-label', choice.label);
      b.setAttribute('data-tip', choice.label);
      b.setAttribute('aria-pressed', String(choice.checked));
      b.addEventListener('click', (event) => state.pick(choice, event.detail === 0));
    }
    if (state.flash === color) {
      b.setAttribute('data-flash', '');
      const badge = doc.createElement('span');
      badge.className = 'devella-fav-badge devella-fav-new';
      badge.setAttribute('aria-hidden', 'true');
      badge.innerHTML = CHECK;
      b.append(badge);
    }
    return b;
  });
  box.append(...swatches);

  const add = doc.createElement('label');
  add.className = 'devella-bb devella-bb-swatch devella-bb-picker devella-fav-add';
  add.setAttribute('data-id', 'fav-add');
  add.setAttribute('data-tip', row.labels.add);
  const dot = doc.createElement('span');
  dot.className = 'devella-dot devella-dot-add';
  dot.setAttribute('aria-hidden', 'true');
  const input = doc.createElement('input');
  input.type = 'color';
  input.value = row.value;
  input.setAttribute('aria-label', row.labels.add);
  // `change` fires when the picker closes on a colour; `input` fires while it is dragged.
  input.addEventListener('change', () => state.save(input.value));
  add.append(dot, input);
  box.append(add);

  if (row.choices.length > 0) {
    const edit = doc.createElement('button');
    edit.type = 'button';
    edit.className = 'devella-fav-edit';
    edit.setAttribute('data-id', 'fav-edit');
    edit.setAttribute('aria-pressed', String(state.editing));
    edit.textContent = state.editing ? row.labels.done : row.labels.edit;
    edit.addEventListener('click', () => state.toggleEdit());
    box.append(edit);
  }
  return { element: box, swatches };
}
