// The rich text surface's element, and its stylesheet: marks, links and list markers as they show
// while typing.

import { CHECK_INK } from './highlights';

const TICK =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M2.7 5.2l1.6 1.7 3.1-3.6' fill='none' stroke='%23fff' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")";

const SURFACE_STYLE = [
  '[data-devella-rich]{white-space:pre-wrap;overflow-wrap:break-word;cursor:text}',
  '[data-devella-rich] [data-block]{position:relative;padding-left:var(--in,0)}',
  '[data-devella-rich] b{font-weight:700}',
  '[data-devella-rich] u{text-decoration:underline}',
  '[data-devella-rich] mark{color:var(--rich-marked,#2b2840);border-radius:.16em;-webkit-box-decoration-break:clone;box-decoration-break:clone}',
  '[data-devella-rich] [data-link]{color:var(--rich-link,#2f6fd6);text-decoration:underline}',
  "[data-devella-rich] [data-kind=bullet]::before{content:'';position:absolute;left:calc(var(--in) * .5 - .085em);top:calc(.5lh - .085em);width:.17em;height:.17em;border-radius:50%;background:currentColor}",
  "[data-devella-rich] [data-kind=number]::before{content:attr(data-number) '.';position:absolute;right:calc(100% - var(--in) + .3em);top:0}",
  "[data-devella-rich] [data-kind=check]::before{content:'';position:absolute;left:.06em;top:calc(.5lh - .31em);width:.62em;height:.62em;box-sizing:border-box;border:.062em solid currentColor;border-radius:50%;cursor:pointer}",
  '[data-devella-rich][data-check-style=box] [data-kind=check]::before{border-radius:22%}',
  `[data-devella-rich] [data-kind=check][data-checked]::before{background:${CHECK_INK} ${TICK} center/100% no-repeat;border-color:${CHECK_INK}}`,
  '[data-devella-rich] [data-kind=check][data-checked]{color:color-mix(in srgb,currentColor 50%,transparent)}',
].join('');

/** Makes the surface's element in `container`, hidden, with its stylesheet before it. */
export function surfaceElement(container: HTMLElement): {
  root: HTMLDivElement;
  sheet: HTMLStyleElement;
} {
  const doc = container.ownerDocument;
  const root = doc.createElement('div');
  root.hidden = true;
  root.contentEditable = 'true';
  root.spellcheck = false;
  root.setAttribute('role', 'textbox');
  root.setAttribute('aria-multiline', 'true');
  root.setAttribute('data-devella-text-editor', '');
  root.setAttribute('data-devella-rich', '');
  const sheet = doc.createElement('style');
  sheet.textContent = SURFACE_STYLE;
  container.append(sheet, root);
  return { root, sheet };
}
