// What the insets come to in px, safe areas counted. The safe areas are CSS values (`env()`) that a
// script cannot read, so an element takes the insets as its padding and the browser works them out.
// The built-in UI's root is such an element for the parts of the UI (ui/bounds.ts); the probe here
// is one for the editor itself, which has insets with the built-in UI turned off too.

import { type EdgeInsets, insetCss, type ResolvedUiInsets, SIDES } from './insets';

/** The insets `element` has as its padding, px. Forces a style update. */
export function readInsets(element: HTMLElement): EdgeInsets {
  const style = element.ownerDocument.defaultView?.getComputedStyle?.(element);
  const px = (value: string | undefined) => Number.parseFloat(value ?? '') || 0;
  return {
    top: px(style?.paddingTop),
    right: px(style?.paddingRight),
    bottom: px(style?.paddingBottom),
    left: px(style?.paddingLeft),
  };
}

export interface InsetProbe {
  /** The insets in use, safe areas counted, px. Forces a style update. */
  read(): EdgeInsets;
  set(insets: ResolvedUiInsets): void;
  destroy(): void;
}

/**
 * Puts an unseen element with `insets` in `container`, to read them from. `onChange` is called
 * when one of them changes: a safe area can, without the editor changing size.
 */
export function mountInsetProbe(
  container: HTMLElement,
  insets: ResolvedUiInsets,
  onChange: () => void,
): InsetProbe {
  const doc = container.ownerDocument;
  const element = doc.createElement('div');
  element.setAttribute('data-devella-insets', '');
  Object.assign(element.style, {
    position: 'absolute',
    inset: '0',
    boxSizing: 'border-box',
    visibility: 'hidden',
    pointerEvents: 'none',
  });
  // The room between the insets stays as large when they swap edges, as on a phone turned from one
  // landscape side to the other. This is as large as the left and top ones, so it changes then.
  const corner = doc.createElement('div');
  Object.assign(corner.style, { position: 'absolute', inset: '0 auto auto 0' });
  element.append(corner);
  const set = (next: ResolvedUiInsets) => {
    for (const side of SIDES) element.style.setProperty(`padding-${side}`, insetCss(next, side));
    corner.style.setProperty('width', insetCss(next, 'left'));
    corner.style.setProperty('height', insetCss(next, 'top'));
  };
  set(insets);
  container.append(element);
  const Observer = doc.defaultView?.ResizeObserver;
  const observer = Observer ? new Observer(onChange) : null;
  observer?.observe(element);
  observer?.observe(corner);
  return {
    read: () => readInsets(element),
    set,
    destroy() {
      observer?.disconnect();
      element.remove();
    },
  };
}
