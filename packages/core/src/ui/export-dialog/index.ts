// The export dialog (spec, Ekspor, impor, dan lisensi): opened from the Export button top-right,
// Ctrl/Cmd + Shift + E, or a `devella-export` event (ui/state.ts) that names a scope, as the
// context menu's export items do. model.ts holds the choices and their rules, view.ts the
// elements, dialog.ts the behaviour. `ui: { export: false }` leaves it out; `editor.export()` still
// works for a host's own UI.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { navAction } from '../../shortcuts/navigation';
import type { FileSaver } from '../file-saver';
import { EXPORT_EVENT, type ExportRequest } from '../state';
import { icon } from '../toolbar/icons';
import { watchSize } from '../toolbar/responsive';
import { ExportDialog } from './dialog';

export { EXPORT_STYLE } from './style';

/**
 * Puts the Export button and the dialog in `root`; its key and its event are heard on `container`
 * (the editor's), and its files go to `save`. Returns a function that removes them.
 */
export function mountExportDialog(
  root: HTMLElement,
  container: HTMLElement,
  editor: Editor,
  t: Translate,
  save: FileSaver,
  /** Puts the button in the actions bar; without one it floats top-right on its own. */
  place?: (button: HTMLElement) => void,
): () => void {
  const doc = root.ownerDocument;
  const dialog = new ExportDialog(root, editor, t, save);

  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'devella-export-button';
  button.setAttribute('aria-label', t('export.button'));
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('data-tip', t('export.button'));
  const label = doc.createElement('span');
  label.className = 'devella-export-button-label';
  label.textContent = t('export.button');
  button.append(icon(doc, 'export'), label);
  button.addEventListener('click', () => dialog.open());
  if (place) place(button);
  else root.append(button);
  // The corner buttons go to icons when the editor gets narrower, as the toolbar's steps say.
  const unwatch = watchSize(root, (size) => {
    button.setAttribute('data-size', size === 'full' ? 'label' : 'icon');
  });

  const onRequest = (event: Event) => dialog.open((event as CustomEvent<ExportRequest>).detail);
  const onKey = (event: KeyboardEvent) => {
    if (event.isComposing || navAction(event) !== 'export') return;
    event.preventDefault();
    event.stopPropagation();
    if (!dialog.isOpen) dialog.open();
  };
  container.addEventListener(EXPORT_EVENT, onRequest);
  // Capture: the key works while typing in a block too.
  container.addEventListener('keydown', onKey as EventListener, true);
  return () => {
    container.removeEventListener(EXPORT_EVENT, onRequest);
    container.removeEventListener('keydown', onKey as EventListener, true);
    unwatch();
    button.remove();
    dialog.destroy();
  };
}
