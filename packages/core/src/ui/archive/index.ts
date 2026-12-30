// Saving the document as a `.devella` file and opening one, from the canvas's context menu: the
// file is saved as the export dialog's files are (ui/file-saver.ts), and opened from the system
// file picker, after asking (confirm.ts) when it would replace a document with something in it. A
// message says how it went. Only the public editor API: `exportArchive`, `importArchive`.

import type { Editor } from '../../api';
import { slugify } from '../../export/names';
import type { Translate } from '../../i18n';
import type { FileSaver } from '../file-saver';
import { confirmOpen } from './confirm';

export { ARCHIVE_STYLE } from './confirm';

export interface ArchiveActions {
  /** Saves the document as a `.devella` file. */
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
  root: HTMLElement,
  container: HTMLElement,
  editor: Editor,
  t: Translate,
  notify: (text: string) => void,
  save: FileSaver,
): ArchiveActions {
  const saveArchive = async (): Promise<string> => {
    const blob = await editor.exportArchive();
    const name = `${slugify(editor.getDocument().title) || 'untitled'}.devella`;
    await save(new File([blob], name, { type: blob.type }));
    return name;
  };
  return {
    save() {
      void saveArchive().then(
        (name) => notify(t('archive.saved', { name })),
        () => notify(t('archive.saveFailed')),
      );
    },
    open() {
      void pickFile(container).then(async (file) => {
        if (!file) return;
        // Nothing to lose in an empty document; otherwise ask first: it cannot be undone.
        const doc = editor.getDocument();
        const empty = doc.elements.length === 0 && doc.sheets.length === 0;
        if (!empty && !(await confirmOpen(root, t, file.name))) return;
        // Rejects when the editor went while the pictures were being stored: nobody is left to tell.
        const result = await editor.importArchive(file).catch(() => null);
        if (!result) return;
        if (!result.ok) notify(t('archive.unreadable', { name: file.name }));
        else if (result.missing > 0) notify(t('archive.missing', { count: result.missing }));
        else notify(t('archive.opened', { name: file.name }));
      });
    },
  };
}
