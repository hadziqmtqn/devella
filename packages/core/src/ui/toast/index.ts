// A short message in a pill at the bottom centre (the prototype's `toast`, in its hint pill):
// "Saved to favorites". Announced politely to assistive technology, gone after 2.4 s. The parts
// of the built-in UI ask for one through UiState.notify. It shows over an open dialog too.

import type { UiState } from '../state';

/** How long a message shows, ms (the prototype's). */
export const TOAST_MS = 2400;

export const TOAST_STYLE = `
.devella-toast {
  position: absolute; left: var(--dv-center-x, 50%); bottom: calc(66px + var(--dv-inset-bottom, 0px) + var(--dv-zoom-lift, 0px)); z-index: 21; transform: translateX(-50%);
  max-width: calc(100% - 24px - var(--dv-inset-x, 0px)); box-sizing: border-box; padding: 8px 14px; border-radius: 10px;
  background: var(--dv-surface); border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
  color: var(--dv-label); pointer-events: none; white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis; font: 500 12.5px/1.2 -apple-system, BlinkMacSystemFont, 'Segoe UI',
    system-ui, sans-serif;
  animation: devella-toast-in 0.16s ease-out;
}
.devella-toast:empty { display: none; }
@keyframes devella-toast-in { from { opacity: 0; transform: translate(-50%, 4px); } }
@media (prefers-reduced-motion: reduce) { .devella-toast { animation: none; } }
`;

/** Puts the message pill in `root`. Returns a function that removes it. */
export function mountToast(root: HTMLElement, state: UiState): () => void {
  const pill = root.ownerDocument.createElement('div');
  pill.className = 'devella-toast';
  pill.setAttribute('role', 'status');
  pill.setAttribute('aria-live', 'polite');
  root.append(pill);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const off = state.onNotify((text) => {
    clearTimeout(timer);
    // Emptied first, so the same message twice is announced twice.
    pill.textContent = '';
    pill.textContent = text;
    timer = setTimeout(() => {
      pill.textContent = '';
    }, TOAST_MS);
  });
  return () => {
    off();
    clearTimeout(timer);
    pill.remove();
  };
}
