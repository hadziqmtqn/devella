// Tooltips for controls with `data-tip` (and `data-key` for a shortcut chip), after the
// prototype: under the control, over it when there is no room; after 420 ms, or 40 ms while
// another is showing; never for touch. Screen readers get the name from `aria-label` and the key
// from `aria-keyshortcuts`, so the tooltip itself is hidden from them. A button whose menu is
// open (`aria-expanded="true"`, e.g. Shape▾ opened on hover) shows no tooltip: the menu sits
// right where the tooltip would, and already names what it holds.

import { edgesOf, readBounds } from '../bounds';

const DELAY = 420;
const QUICK = 40;
const HIDE = 60;
const GAP = 8;
const MARGIN = 8;

/** Shows tooltips for controls inside `root`. Returns a function that stops. */
export function mountTooltips(root: HTMLElement): () => void {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  if (!win) return () => {};
  const tip = doc.createElement('div');
  tip.className = 'devella-tooltip';
  tip.setAttribute('aria-hidden', 'true');
  tip.hidden = true;
  root.append(tip);
  let timer = 0;
  let shownFor: Element | null = null;

  const owner = (event: Event): HTMLElement | null => {
    const target = event.target as Element | null;
    return (target?.closest?.('[data-tip]') as HTMLElement | null) ?? null;
  };
  const expanded = (el: Element) => el.getAttribute('aria-expanded') === 'true';
  const show = (el: HTMLElement) => {
    if (!el.isConnected || expanded(el)) return;
    shownFor = el;
    const label = doc.createElement('span');
    label.textContent = el.getAttribute('data-tip') ?? '';
    tip.replaceChildren(label);
    const key = el.getAttribute('data-key');
    if (key) {
      const kbd = doc.createElement('kbd');
      kbd.textContent = key;
      tip.append(kbd);
    }
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const a = root.getBoundingClientRect();
    const edges = edgesOf(readBounds(root));
    let y = r.bottom + GAP - a.top;
    if (y + t.height > edges.bottom - MARGIN) y = r.top - t.height - GAP - a.top;
    const x = r.left + r.width / 2 - t.width / 2 - a.left;
    tip.style.left = `${Math.round(Math.max(edges.left + MARGIN, Math.min(x, edges.right - t.width - MARGIN)))}px`;
    tip.style.top = `${Math.round(y)}px`;
  };
  const hide = () => {
    win.clearTimeout(timer);
    tip.hidden = true;
    shownFor = null;
  };

  const onOver = (event: PointerEvent) => {
    const el = owner(event);
    if (!el || event.pointerType === 'touch' || el === shownFor) return;
    win.clearTimeout(timer);
    timer = win.setTimeout(() => show(el), tip.hidden ? DELAY : QUICK);
  };
  const onOut = (event: PointerEvent) => {
    const el = owner(event);
    if (!el || el.contains(event.relatedTarget as Node | null)) return;
    win.clearTimeout(timer);
    timer = win.setTimeout(hide, HIDE);
  };
  root.addEventListener('pointerover', onOver as EventListener);
  root.addEventListener('pointerout', onOut as EventListener);
  root.addEventListener('pointerdown', hide);
  // A menu opening under the tooltip's control (on hover, after the tooltip showed) hides it.
  const Observer = (win as Window & typeof globalThis).MutationObserver;
  const observer = Observer
    ? new Observer((records) => {
        if (records.some((r) => r.target === shownFor && expanded(r.target as Element))) hide();
      })
    : null;
  observer?.observe(root, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
  return () => {
    observer?.disconnect();
    hide();
    root.removeEventListener('pointerover', onOver as EventListener);
    root.removeEventListener('pointerout', onOut as EventListener);
    root.removeEventListener('pointerdown', hide);
    tip.remove();
  };
}
