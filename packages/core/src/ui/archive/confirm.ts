// Asking before a `.devella` file replaces the document: a small modal card over a dimmed editor
// (the export dialog's look) with Cancel and Open. Cancel has focus, so Enter does not throw the
// open document away; Esc and a press on the backdrop cancel too; Tab stays on the two buttons.

import type { Translate } from '../../i18n';

/** Also for the card shown while the file is being opened (opening.ts). */
export const CONFIRM_STYLE = `
.devella-confirm-backdrop {
  position: absolute; inset: 0; z-index: 10; display: grid; place-items: center;
  padding: calc(16px + var(--dv-inset-top, 0px)) calc(16px + var(--dv-inset-right, 0px)) calc(16px + var(--dv-inset-bottom, 0px)) calc(16px + var(--dv-inset-left, 0px));
  box-sizing: border-box; background: var(--dv-backdrop);
}
.devella-confirm {
  width: min(360px, 100%); box-sizing: border-box; padding: 18px 20px 16px; border-radius: 16px;
  background: var(--dv-surface-solid); color: var(--dv-label); box-shadow: var(--dv-shadow-dialog);
  font: 13px/1.4 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-confirm h2 { margin: 0 0 6px; font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
.devella-confirm p { margin: 0 0 16px; color: var(--dv-label-2); }
.devella-confirm-actions { display: flex; justify-content: flex-end; gap: 8px; }
.devella-confirm button {
  -webkit-tap-highlight-color: transparent; font: inherit; font-weight: 600;
  margin: 0; height: 32px; padding: 0 14px; border-radius: 9px; border: 0; cursor: default;
  background: var(--dv-fill); color: var(--dv-label);
}
.devella-confirm button:hover { background: var(--dv-fill-2); }
.devella-confirm button[data-action='open'] { background: var(--dv-tint-strong); color: var(--dv-on-tint); }
.devella-confirm button[data-action='open']:hover { background: var(--dv-tint-strong-hover); }
.devella-confirm button:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 2px; }
@media (pointer: coarse) { .devella-confirm button { height: 44px; } }
.devella-confirm:focus { outline: none; }
/* Over whatever is open: the host opens a file at any time. */
.devella-opening { z-index: 21; animation: devella-opening 0.12s 0.3s backwards; }
@keyframes devella-opening { from { opacity: 0; } }
`;

/** Asks whether to open file `name` in place of the document. Resolves to the answer. */
export function confirmOpen(root: HTMLElement, t: Translate, name: string): Promise<boolean> {
  const doc = root.ownerDocument;
  // Inside a shadow root the page's active element is the host: ask the root the UI is in.
  const scope = (root.getRootNode?.() ?? doc) as Document | ShadowRoot;
  const before = (scope.activeElement ?? null) as HTMLElement | null;
  const backdrop = doc.createElement('div');
  backdrop.className = 'devella-confirm-backdrop';
  const card = doc.createElement('div');
  card.className = 'devella-confirm';
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-modal', 'true');
  const title = doc.createElement('h2');
  title.id = `devella-confirm-${Math.random().toString(36).slice(2, 8)}`;
  title.textContent = t('archive.confirm.title', { name });
  const text = doc.createElement('p');
  text.id = `${title.id}-text`;
  text.textContent = t('archive.confirm.text');
  card.setAttribute('aria-labelledby', title.id);
  card.setAttribute('aria-describedby', text.id);
  const button = (action: string, label: string) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.setAttribute('data-action', action);
    b.textContent = label;
    return b;
  };
  const cancel = button('cancel', t('archive.confirm.cancel'));
  const open = button('open', t('archive.confirm.open'));
  const actions = doc.createElement('div');
  actions.className = 'devella-confirm-actions';
  actions.append(cancel, open);
  card.append(title, text, actions);
  backdrop.append(card);
  root.append(backdrop);
  cancel.focus();

  return new Promise((resolve) => {
    const done = (answer: boolean) => {
      backdrop.remove();
      before?.focus?.({ preventScroll: true });
      resolve(answer);
    };
    cancel.addEventListener('click', () => done(false));
    open.addEventListener('click', () => done(true));
    backdrop.addEventListener('pointerdown', (event) => {
      if (event.target === backdrop) done(false);
    });
    card.addEventListener('keydown', (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        done(false);
      } else if (event.key === 'Tab') {
        event.preventDefault();
        (scope.activeElement === cancel ? open : cancel).focus();
      }
    });
  });
}
