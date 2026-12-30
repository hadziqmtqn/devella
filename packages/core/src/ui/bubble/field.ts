// A bar's text field row (a link address): the input and, when the field suggests anything, a
// list of suggestions under it (page names, spec "Link antarhalaman"). Typing filters the list;
// ↓ and ↑ pick a suggestion, Enter applies it (or the text typed), a click on one applies it, and
// Esc closes the row.

import type { BarField } from './model';

export interface FieldRow {
  /** The row's content. */
  element: HTMLElement;
  input: HTMLInputElement;
}

export interface FieldActions {
  /** Applies `value` and closes the row; `keyboard` when it was not clicked. */
  apply(value: string, keyboard: boolean): void;
  /** Closes the row without applying. */
  cancel(): void;
}

let fields = 0;

/** The content of `entry`'s row. */
export function drawField(doc: Document, entry: BarField, actions: FieldActions): FieldRow {
  fields += 1;
  const listId = `devella-suggest-${fields}`;
  const box = doc.createElement('div');
  box.className = 'devella-bar-fieldbox';
  const input = doc.createElement('input');
  input.type = 'text';
  input.inputMode = 'url';
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.className = 'devella-bar-field';
  // What differs from it is being typed.
  input.defaultValue = entry.value;
  input.value = entry.value;
  input.setAttribute('data-id', `${entry.id}-field`);
  input.placeholder = entry.placeholder;
  input.setAttribute('aria-label', entry.label);
  const list = doc.createElement('div');
  list.className = 'devella-bar-suggest';
  list.id = listId;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', entry.label);
  box.append(input, list);

  let options: readonly string[] = [];
  let active = -1;
  const show = () => {
    options = entry.suggest?.(input.value) ?? [];
    active = Math.min(active, options.length - 1);
    list.replaceChildren(
      ...options.map((value, i) => {
        const option = doc.createElement('button');
        option.type = 'button';
        option.tabIndex = -1;
        option.className = 'devella-bar-option';
        option.id = `${listId}-${i}`;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(i === active));
        option.textContent = value;
        option.addEventListener('click', (event) => actions.apply(value, event.detail === 0));
        return option;
      }),
    );
    list.hidden = options.length === 0;
    if (entry.suggest) {
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-controls', listId);
      input.setAttribute('aria-expanded', String(options.length > 0));
    }
    if (active >= 0) input.setAttribute('aria-activedescendant', `${listId}-${active}`);
    else input.removeAttribute('aria-activedescendant');
  };
  show();

  input.addEventListener('input', () => {
    active = -1;
    show();
  });
  input.addEventListener('keydown', (event: KeyboardEvent) => {
    event.stopPropagation(); // typing here is not an editor shortcut
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (options.length === 0) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = (active + step + options.length + 1) % (options.length + 1);
      if (active === options.length) active = -1;
      show();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const value = options[active] ?? input.value;
      input.value = input.defaultValue = value;
      actions.apply(value, true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      actions.cancel();
    }
  });
  return { element: box, input };
}
