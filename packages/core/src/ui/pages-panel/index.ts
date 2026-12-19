// The Pages panel (spec, Halaman dan ukuran kertas; Navigasi): opened from the sidebar button
// top-left, it has a Pages tab (page-list.ts: thumbnails, reorder, rename, + page and Add cover)
// and an Outline tab (outline-list.ts). It closes from its button, Esc, or a click outside it.
// Nothing in it runs while it is closed, so it costs a pan nothing. Uses only the public editor
// API; `ui: { pages: false }` leaves it out.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { coverOf } from '../../pages/cover';
import type { PageMenuOpener } from '../context-menu/requests';
import { icon } from '../toolbar/icons';
import { OutlineList } from './outline-list';
import { PageList } from './page-list';
import { Thumbnails } from './thumbnails';

export { PAGES_STYLE } from './style';

type Tab = 'pages' | 'outline';

let panels = 0;

/**
 * Puts the sidebar button in `bar` (the brand bar) and the panel in `root`; a press elsewhere in `container` (the editor's)
 * closes it. Returns a function that removes them.
 */
export function mountPagesPanel(
  root: HTMLElement,
  container: HTMLElement,
  editor: Editor,
  t: Translate,
  /** Another control (the page indicator) asking it to open or close. */
  onToggle?: (listener: () => void) => () => void,
  /** Where its button goes: the brand bar, first. */
  bar: HTMLElement = root,
  /** Opens a page's menu from its row; absent without the context menu. */
  menu?: PageMenuOpener,
): () => void {
  const doc = root.ownerDocument;
  panels += 1;
  const panelId = `devella-pages-${panels}`;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string) => {
    const el = doc.createElement(tag);
    el.className = className;
    return el;
  };
  const button = (className: string, label: string, iconName: Parameters<typeof icon>[1]) => {
    const b = make('button', className);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.setAttribute('data-tip', label);
    b.append(icon(doc, iconName));
    return b;
  };

  const toggle = button('devella-pages-toggle', t('pages.toggle'), 'sidebar');
  toggle.setAttribute('aria-pressed', 'false');
  toggle.setAttribute('aria-controls', panelId);

  const panel = make('aside', 'devella-pages');
  panel.id = panelId;
  panel.hidden = true;
  panel.setAttribute('aria-label', t('pages.label'));

  const head = make('div', 'devella-pages-head');
  const tabs = make('div', 'devella-pages-tabs');
  tabs.setAttribute('role', 'tablist');
  const tabButton = (tab: Tab) => {
    const b = make('button', '');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('data-tab', tab);
    b.id = `${panelId}-${tab}-tab`;
    b.setAttribute('aria-controls', `${panelId}-${tab}`);
    b.textContent = t(`pages.tab.${tab}`);
    return b;
  };
  const pagesTab = tabButton('pages');
  const outlineTab = tabButton('outline');
  tabs.append(pagesTab, outlineTab);
  const count = make('span', 'devella-pages-count');
  const cover = button('devella-pages-action', t('pages.addCover'), 'cover');
  cover.setAttribute('data-pages-action', 'cover');
  const add = button('devella-pages-action', t('pages.add'), 'plus');
  add.setAttribute('data-pages-action', 'add');
  head.append(tabs, count, cover, add);

  const body = (tab: Tab) => {
    const el = make('div', 'devella-pages-body');
    el.id = `${panelId}-${tab}`;
    el.setAttribute('role', 'tabpanel');
    el.setAttribute('aria-labelledby', `${panelId}-${tab}-tab`);
    return el;
  };
  const pagesBody = body('pages');
  const outlineBody = body('outline');
  const thumbnails = new Thumbnails(pagesBody, `${panelId}-thumb`);
  // A page shown from the panel is centred in the room right of it, not under it.
  const showSheet = (id: string) => {
    const at = panel.getBoundingClientRect?.();
    const host = container.getBoundingClientRect?.();
    const left = !panel.hidden && at && host && at.width > 0 ? at.right - host.left : 0;
    editor.zoomToSheet(id, { clear: { left } });
  };
  const list = new PageList(editor, t, thumbnails, doc, showSheet, menu);
  const outline = new OutlineList(editor, t, doc, showSheet);
  pagesBody.append(list.element);
  outlineBody.append(outline.element);
  panel.append(head, pagesBody, outlineBody);
  bar.insertBefore(toggle, bar.firstChild);
  root.append(panel);

  let tab: Tab = 'pages';
  let open = false;

  const render = () => {
    if (!open) return;
    const document = editor.getDocument();
    const n = document.sheets.length;
    count.textContent = String(n);
    count.setAttribute('aria-label', t('pages.count', { count: n }));
    cover.hidden = tab !== 'pages' || coverOf(document) !== undefined;
    add.hidden = tab !== 'pages';
    if (tab === 'pages') list.render(document);
    else outline.render(document);
  };
  const showTab = (next: Tab) => {
    tab = next;
    for (const [b, name] of [
      [pagesTab, 'pages'],
      [outlineTab, 'outline'],
    ] as const) {
      b.setAttribute('aria-selected', String(name === tab));
      b.setAttribute('tabindex', name === tab ? '0' : '-1');
    }
    pagesBody.hidden = tab !== 'pages';
    outlineBody.hidden = tab !== 'outline';
    render();
  };
  const setOpen = (next: boolean, refocus = false) => {
    if (next === open) return;
    open = next;
    panel.hidden = !open;
    toggle.setAttribute('aria-pressed', String(open));
    if (open) showTab(tab);
    else {
      thumbnails.stop(editor.getDocument().sheets.map((s) => s.id));
      if (refocus) toggle.focus();
    }
  };

  toggle.addEventListener('click', () => setOpen(!open));
  const offToggle = onToggle?.(() => setOpen(!open));
  tabs.addEventListener('click', (event) => {
    const name = (event.target as Element | null)?.closest?.('[role="tab"]');
    if (name) showTab(name.getAttribute('data-tab') as Tab);
  });
  tabs.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    showTab(tab === 'pages' ? 'outline' : 'pages');
    (tab === 'pages' ? pagesTab : outlineTab).focus();
  });
  add.addEventListener('click', () => {
    const like = list.current ?? undefined;
    const id = editor.addSheet(like ? { like } : {});
    render();
    list.focus(id);
  });
  cover.addEventListener('click', () => {
    const id = editor.addCover();
    render();
    if (id) {
      showSheet(id);
      list.focus(id);
    }
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.stopPropagation();
      setOpen(false, true);
    }
  });
  // A press elsewhere in the editor closes it; one in the settings panel, the context menu or a
  // rename field doesn't (the spec: the style panel, and menus and dialogs opened from it).
  const KEEP = ['devella-settings', 'devella-ctx', 'devella-rename'];
  const outside = (event: PointerEvent) => {
    if (!open) return;
    const path = event.composedPath?.() ?? [];
    if (path.includes(panel) || path.includes(toggle)) return;
    if (path.some((node) => KEEP.some((c) => (node as Element).classList?.contains(c)))) return;
    setOpen(false);
  };
  container.addEventListener('pointerdown', outside as EventListener, true);
  const offChange = editor.on('change', render);

  return () => {
    offToggle?.();
    offChange();
    container.removeEventListener('pointerdown', outside as EventListener, true);
    thumbnails.stop();
    list.destroy();
    toggle.remove();
    panel.remove();
  };
}
