// The system file picker for pictures: a hidden file input, clicked, and removed once files are
// picked (or when the next picker opens, after a cancelled one). Browser only.

import { IMAGE_ACCEPT } from './processor';

const MARK = 'data-devella-picker';

/**
 * Opens the file picker in `container`'s page for picture files (several when `multiple`).
 * Resolves to the files picked; a cancelled picker never resolves.
 */
export function pickImageFiles(container: HTMLElement, multiple: boolean): Promise<File[]> {
  for (const old of Array.from(container.querySelectorAll(`input[${MARK}]`))) old.remove();
  const input = container.ownerDocument.createElement('input');
  input.type = 'file';
  input.accept = IMAGE_ACCEPT;
  input.multiple = multiple;
  input.hidden = true;
  input.setAttribute(MARK, '');
  // In the page, not detached: older Safari opens no picker for an input outside the document.
  container.append(input);
  return new Promise((resolve) => {
    // Only `change` counts: Firefox can send `cancel` before the files it then picks.
    input.addEventListener(
      'change',
      () => {
        input.remove();
        resolve(Array.from(input.files ?? []));
      },
      { once: true },
    );
    input.click();
  });
}
