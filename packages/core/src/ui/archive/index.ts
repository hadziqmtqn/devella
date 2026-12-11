// Saving the document as a `.devella` file and opening one, from the canvas's context menu: the
// file is downloaded as the export dialog's files are, and opened from the system file picker. A
// message says how it went. Only the public editor API: `exportArchive`, `importArchive`.

import type { Editor } from '../../api';
import { slugify } from '../../export/names';
import type { Translate } from '../../i18n';
import { saveFile } from '../export-dialog/download';

export interface ArchiveActions {
  /** Downloads the document as a `.devella` file. */
  save(): void;
  /** Opens a `.devella` file from the file picker in place of the document. */
  open(): void;
}

const MARK = 'data-devella-archive-picker';

// A hidden file input, clicked; removed once a file is picked, or when the next picker opens.
function pickFile(container: HTMLElement): Promise<File | null> {
  for (const old of Array.from(container.querySelectorAll(`input[${MARK}]`))) old.remove();
  const input = container.ownerDocument.createElement('input');
  input.type = 'file';
  input.accept = '.devella,application/zip';
  input.hidden = true;
  input.setAttribute(MARK, '');
  container.append(input);
  return new Promise((resolve) => {
    input.addEventListener(
      'change',
      () => {
        input.remove();
        resolve(input.files?.[0] ?? null);
      },
      { once: true },
    );
    input.click();
  });
}

export function archiveActions(
  container: HTMLElement,
  editor: Editor,
  t: Translate,
  notify: (text: string) => void,
): ArchiveActions {
  return {
    save() {
      void editor.exportArchive().then(
        (blob) => {
          const name = `${slugify(editor.getDocument().title) || 'untitled'}.devella`;
          saveFile(container.ownerDocument, new File([blob], name, { type: blob.type }));
          notify(t('archive.saved', { name }));
        },
        () => notify(t('archive.saveFailed')),
      );
    },
    open() {
      void pickFile(container).then(async (file) => {
        if (!file) return;
        const result = await editor.importArchive(file);
        if (!result.ok) notify(t('archive.unreadable', { name: file.name }));
        else if (result.missing > 0) notify(t('archive.missing', { count: result.missing }));
        else notify(t('archive.opened', { name: file.name }));
      });
    },
  };
}
