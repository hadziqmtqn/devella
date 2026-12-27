// The Library panel (spec, "Ikon, logo, dan Pustaka"; #259): opened from Insert → Library, docked
// top-left where the Pages panel opens (opening one closes the other). Tabs Icons, Logos and My
// assets, a search field, and the icons as tiles: a click places one in the middle of the screen,
// a drag places it where it is let go. It stays open while icons are placed, and closes from its
// × or Esc. Nothing in it runs while it is closed. Uses only the public editor API;
// `ui: { library: false }` leaves it out.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { PreferenceStorage } from '../storage';
import { icon } from '../toolbar/icons';
import { LibraryContent, type LibraryTab } from './content';
import { bindTileDrag } from './drag';
import { gatherDrop } from './gather';

export { LIBRARY_STYLE } from './style';

const TABS: readonly LibraryTab[] = ['icons', 'logos', 'mine'];

export interface LibraryPanel {
  /** Opens the panel, or closes it when it is open. */
  toggle(): void;
  close(): void;
  destroy(): void;
}

let panels = 0;

/** Puts the panel in `root` (the UI's); `container` is the editor's. */
export function mountLibraryPanel(
  root: HTMLElement,
  container: HTMLElement,
  editor: Editor,
  t: Translate,
  /** The page indicator asking the Pages panel to open: this one closes. */
  onPages?: (listener: () => void) => () => void,
  /** Where the user's choices (online sources turned on) are kept. */
  storage: PreferenceStorage | null = null,
  /** Shows a short message. */
  notify: (text: string) => void = () => {},
): LibraryPanel {
  const doc = root.ownerDocument;
  panels += 1;
  const panelId = `devella-library-${panels}`;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string) => {
    const el = doc.createElement(tag);
    el.className = className;
    return el;
  };

  const panel = make('aside', 'devella-library');
  panel.id = panelId;
  panel.hidden = true;
  panel.setAttribute('aria-label', t('library.title'));

  const head = make('div', 'devella-library-head');
  const tabs = make('div', 'devella-library-tabs');
  tabs.setAttribute('role', 'tablist');
  const tabButtons = TABS.map((name) => {
    const b = make('button', '');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('data-tab', name);
    b.id = `${panelId}-${name}-tab`;
    b.setAttribute('aria-controls', `${panelId}-body`);
    b.textContent = t(`library.tab.${name}`);
    return b;
  });
  tabs.append(...tabButtons);
  const close = make('button', 'devella-library-close');
  close.type = 'button';
  close.setAttribute('aria-label', t('library.close'));
  close.setAttribute('data-tip', t('library.close'));
  close.append(icon(doc, 'close'));
  head.append(tabs, close);

  const search = make('input', 'devella-library-search');
  search.type = 'search';
  search.placeholder = t('library.search');
  search.setAttribute('aria-label', t('library.search'));
  search.setAttribute('autocomplete', 'off');
  search.spellcheck = false;

  const info = make('div', 'devella-library-info');
  info.setAttribute('aria-live', 'polite');
  const content = new LibraryContent(
    editor,
    t,
    doc,
    (text) => {
      info.textContent = text || t('library.hint');
    },
    storage,
    notify,
  );
  content.element.id = `${panelId}-body`;
  content.element.setAttribute('role', 'tabpanel');
  panel.append(head, search, content.element, info);
  root.append(panel);

  const stopDrag = bindTileDrag(content.element, {
    container,
    ui: root,
    editor,
    tileAt: (target) => content.tileAt(target),
    picture: (tile) => content.picture(tile),
    drop: (tile, at) => content.drop(tile, at),
  });

  let open = false;
  let tab: LibraryTab = 'icons';

  // Monochrome icons are previewed in the panel's text colour.
  const color = () => {
    const win = doc.defaultView;
    return (win?.getComputedStyle?.(panel).color || '').trim() || '#1c1c1e';
  };
  const render = () => {
    if (!open) return;
    for (const b of tabButtons) {
      const on = b.getAttribute('data-tab') === tab;
      b.setAttribute('aria-selected', String(on));
      b.setAttribute('tabindex', on ? '0' : '-1');
    }
    content.element.setAttribute('aria-labelledby', `${panelId}-${tab}-tab`);
    content.render(tab, search.value ?? '', color());
    info.textContent = t('library.hint');
  };
  const setOpen = (next: boolean, refocus = false) => {
    if (next === open) return;
    open = next;
    panel.hidden = !open;
    if (open) {
      // Focus lays the panel out, so it comes before the tiles, and after the ones from last time
      // are gone: the new ones are laid out with the frame.
      content.element.replaceChildren();
      search.focus();
      render();
    } else {
      content.rest();
      if (refocus) editor.focus();
    }
  };

  // SVG files, a folder or a ZIP dropped on the panel make a pack (#260); the canvas below does
  // not take them as pictures.
  const carriesFiles = (event: DragEvent) =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');
  panel.addEventListener('dragover', (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    panel.classList.add('devella-library-dropping');
  });
  panel.addEventListener('dragleave', (event) => {
    if (!panel.contains(event.relatedTarget as Node | null)) {
      panel.classList.remove('devella-library-dropping');
    }
  });
  panel.addEventListener('drop', (event) => {
    panel.classList.remove('devella-library-dropping');
    if (!carriesFiles(event) || !event.dataTransfer || !editor.canInsertIcons()) return;
    event.preventDefault();
    event.stopPropagation();
    const data = event.dataTransfer;
    void gatherDrop(data).then((gathered) => {
      tab = 'icons';
      search.value = '';
      render();
      content.offerPack(gathered);
    });
  });

  tabs.addEventListener('click', (event) => {
    const b = (event.target as Element | null)?.closest?.('[role="tab"]');
    if (!b) return;
    tab = b.getAttribute('data-tab') as LibraryTab;
    render();
  });
  tabs.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    const i = TABS.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : -1);
    tab = TABS[(i + TABS.length) % TABS.length] as LibraryTab;
    render();
    tabButtons[TABS.indexOf(tab)]?.focus();
  });
  close.addEventListener('click', () => setOpen(false, true));
  search.addEventListener('input', render);
  search.addEventListener('keydown', (event) => {
    // Down goes from the field to the icons.
    if (event.key === 'ArrowDown' && content.focusFirst()) event.preventDefault();
    // Keys typed here are the field's, not the canvas's shortcuts.
    if (event.key !== 'Escape') event.stopPropagation();
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.stopPropagation();
      setOpen(false, true);
    }
  });
  // The Pages panel opens in the same place: its button or the page indicator closes this one
  // (a press here already closes the Pages panel the other way round).
  const pagesPressed = (event: PointerEvent) => {
    if (!open) return;
    const path = event.composedPath?.() ?? [];
    if (path.some((node) => (node as Element).classList?.contains('devella-pages-toggle'))) {
      setOpen(false);
    }
  };
  const offPages = onPages?.(() => setOpen(false));
  container.addEventListener('pointerdown', pagesPressed as EventListener, true);
  const offLibrary = editor.on('librarychange', render);
  // My assets follows the document; the other tabs follow the packs.
  const offChange = editor.on('change', () => {
    if (tab === 'mine') render();
  });

  return {
    toggle: () => setOpen(!open),
    close: () => setOpen(false),
    destroy() {
      offLibrary();
      offChange();
      offPages?.();
      container.removeEventListener('pointerdown', pagesPressed as EventListener, true);
      stopDrag();
      content.destroy();
      panel.remove();
    },
  };
}
