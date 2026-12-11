// The actions bar at the top-right (the prototype's `.actions`): Page (adds a page like the one in
// view, after the last, and shows it), the Export button (the export dialog puts it here), and
// the More (⋯) menu with Keyboard shortcuts and Clear all elements. Below the full toolbar width
// Page and Export go to icons (and Page steps aside while the grouped toolbar needs the room); on
// a narrow (mobile) screen only ⋯ stays, and Add page and Export move to the top of its menu.
// Reading mode hides it with the rest of the UI. Uses only the
// public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { EDIT_SHORTCUTS } from '../../shortcuts/editing';
import { formatShortcut } from '../context-menu/shortcuts';
import { icon } from '../toolbar/icons';
import { watchSize } from '../toolbar/responsive';
import { MoreMenu } from './more-menu';
import { openShortcutsDialog } from './shortcuts-dialog';

export { ACTIONS_STYLE } from './style';

export interface ActionsOptions {
  /** The Page button (`ui.pages`). */
  page: boolean;
  /** The More menu (`ui.more`). */
  more: boolean;
  /** The export dialog puts its button here (`ui.export`); on a narrow screen ⋯ has Export. */
  export: boolean;
  /** Writes shortcuts the Mac way. */
  mac: boolean;
  /** Shows a short message (the toast). */
  notify(text: string): void;
}

export interface ActionsBar {
  readonly element: HTMLElement;
  /** Puts `button` (Export) before the More button. */
  place(button: HTMLElement): void;
  destroy(): void;
}

export function mountActionsBar(
  root: HTMLElement,
  container: HTMLElement,
  editor: Editor,
  t: Translate,
  options: ActionsOptions,
): ActionsBar {
  const doc = root.ownerDocument;
  const bar = doc.createElement('div');
  bar.className = 'devella-actions';
  const offs: (() => void)[] = [];

  const addPage = () => {
    const like = editor.getCurrentSheet() ?? undefined;
    const id = editor.addSheet(like ? { like } : {});
    editor.zoomToSheet(id);
  };
  // The Export button, once the export dialog has put it here.
  let exportButton: HTMLElement | null = null;
  if (options.page) {
    const page = doc.createElement('button');
    page.type = 'button';
    page.className = 'devella-action';
    page.setAttribute('data-action', 'page');
    page.setAttribute('aria-label', t('pages.add'));
    page.setAttribute('data-tip', t('pages.add'));
    const label = doc.createElement('span');
    label.className = 'devella-action-label';
    label.textContent = t('actions.page');
    page.append(icon(doc, 'page-add'), label);
    page.addEventListener('click', addPage);
    bar.append(page);
  }

  let more: HTMLButtonElement | null = null;
  let menu: MoreMenu | null = null;
  let closeDialog: (() => void) | null = null;
  if (options.more) {
    more = doc.createElement('button');
    more.type = 'button';
    more.className = 'devella-action-more';
    more.setAttribute('aria-label', t('actions.more'));
    more.setAttribute('data-tip', t('actions.more'));
    more.append(icon(doc, 'more'));
    menu = new MoreMenu(
      more,
      [
        ...(options.page
          ? [
              {
                id: 'page',
                label: t('pages.add'),
                icon: 'page-add',
                mobile: true,
                run: addPage,
              } as const,
            ]
          : []),
        ...(options.export
          ? [
              {
                id: 'export',
                label: t('export.button'),
                icon: 'export',
                mobile: true,
                run: () => exportButton?.click(),
              } as const,
            ]
          : []),
        {
          id: 'shortcuts',
          label: t('actions.shortcuts'),
          icon: 'keyboard',
          run: () => {
            closeDialog?.();
            closeDialog = openShortcutsDialog(root, t, options.mac);
          },
        },
        {
          id: 'clear',
          label: t('actions.clear'),
          icon: 'trash',
          run: () => {
            const ids = editor.getDocument().elements.map((el) => el.id);
            // Locked blocks stay, as Delete leaves them.
            if (editor.deleteElements(ids).length === 0) {
              return options.notify(t('actions.clearEmpty'));
            }
            const undo = formatShortcut(EDIT_SHORTCUTS.undo, options.mac, t);
            options.notify(t('actions.cleared', { undo }));
          },
        },
      ],
      t,
    );
    bar.append(more, menu.element);
  }

  // Page and Export go to icons below the full width, as the toolbar's steps say. While the
  // toolbar is grouped there is no room for Page beside it: adding a page stays in the Pages
  // panel. On a narrow screen only ⋯ stays; its menu has Add page and Export.
  const SIZES = { full: 'label', compact: 'icon', grouped: 'tight', mobile: 'mobile' } as const;
  offs.push(
    watchSize(container, (size) => {
      bar.setAttribute('data-size', SIZES[size]);
      menu?.setMobile(size === 'mobile');
    }),
  );
  root.append(bar);
  return {
    element: bar,
    place(button) {
      exportButton = button;
      bar.insertBefore(button, more);
    },
    destroy() {
      for (const off of offs) off();
      menu?.destroy();
      closeDialog?.();
      bar.remove();
    },
  };
}
