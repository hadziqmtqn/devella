// Saving the document as a `.devella` file and opening one, from the canvas's context menu: the
// file is saved as the export dialog's files are (ui/file-saver.ts), and opened from the system
// file picker, after asking (confirm.ts) when it would replace a document with something in it. A
// message says how it went. While one is being opened, the editor waits behind a card with Cancel
// (opening.ts). Only the public editor API: `exportArchive`, `importArchive`, `cancelImport`.

import type { Editor } from '../../api';
import type { ArchiveImportResult } from '../../archive';
import { slugify } from '../../export/names';
import type { Translate } from '../../i18n';
import type { FileSaver } from '../file-saver';
import { confirmOpen } from './confirm';

export { CONFIRM_STYLE } from './confirm';
export { mountOpening } from './opening';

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
  // Resolves to the message that says how it went.
  const saveArchive = async (): Promise<string> => {
    // Read first: by the time the pictures are there, the host may show another document.
    const name = `${slugify(editor.getDocument().title) || 'untitled'}.devella`;
    let missing = 0;
    const blob = await editor.exportArchive({
      missing: (count) => {
        missing = count;
      },
    });
    await save(new File([blob], name, { type: blob.type }));
    if (missing > 0) return t('archive.savedMissing', { name, count: missing });
    return t('archive.saved', { name });
  };
  const opened = (name: string, { missing, notStored }: ArchiveImportResult): string => {
    if (missing === 0) return t('archive.opened', { name });
    if (notStored === 0) return t('archive.missing', { count: missing });
    if (notStored === missing) return t('archive.notStored', { count: missing });
    return t('archive.notStoredSome', { count: missing, notStored });
  };
  return {
    save() {
      void saveArchive().then(
        (message) => notify(message),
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
        const { name } = file;
        let result: ArchiveImportResult;
        try {
          result = await editor.importArchive(file);
        } catch (error) {
          notify(t('archive.openFailed', { name }));
          throw error; // a bug, here or in the host's code: it is for whoever watches for those
        }
        if (result.problem === 'cancelled') return; // by the user, who knows
        // `changed` is also what an editor that is gone answers: its messages go nowhere.
        if (result.problem === 'changed') notify(t('archive.changed', { name }));
        else if (!result.ok) notify(t('archive.unreadable', { name }));
        else notify(opened(name, result));
      });
    },
  };
}
