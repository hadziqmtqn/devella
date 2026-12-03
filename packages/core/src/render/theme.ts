// The tone the theme gives an editor's canvas when the document sets no canvas colour. The
// editor's stylesheet (DESK_STYLE) paints the desk colour behind the canvas per theme, so the tone
// is read back from there: what the desk shows is what elements are drawn against. The watermark
// and the scene read it the same way and watch it change. Browser only.

import { type Tone, toneOfColor } from '../color';

/** The tone of the first opaque background from `node` up, crossing shadow roots; else light. */
export function backgroundTone(node: Node | null, win: Window): Tone {
  let at: Node | null = node;
  while (at) {
    if (at.nodeType === 1) {
      const tone = toneOfColor(win.getComputedStyle(at as globalThis.Element).backgroundColor);
      if (tone) return tone;
    }
    at = at.parentNode ?? (at as ShadowRoot).host ?? null;
  }
  return 'light';
}

/** The theme's tone behind `svg`, or null while it cannot be read (no window, not in a page). */
export function themeTone(svg: SVGSVGElement): Tone | null {
  const win = svg.ownerDocument.defaultView;
  if (!win?.getComputedStyle || !svg.isConnected) return null;
  return backgroundTone(svg, win);
}

/**
 * Calls `onChange` when the theme behind `svg` may have changed: the system switched between
 * light and dark, or the canvas's `data-theme` changed. Returns the function that stops watching.
 */
export function watchTheme(svg: SVGSVGElement, onChange: () => void): () => void {
  const win = svg.ownerDocument.defaultView;
  const scheme = win?.matchMedia?.('(prefers-color-scheme: dark)');
  scheme?.addEventListener('change', onChange);
  const Observer = win?.MutationObserver;
  const observer = Observer ? new Observer(() => onChange()) : null;
  observer?.observe(svg, { attributes: true, attributeFilter: ['data-theme'] });
  return () => {
    scheme?.removeEventListener('change', onChange);
    observer?.disconnect();
  };
}
