// The SVG sanitizer `<devella-canvas>` passes to core (CLAUDE.md, rule 3): DOMPurify with its SVG
// profile, then a pass that removes every reference to something outside the file. The result is
// stored and shown as an image (`<image href=blob:…>`), never put into the page.

import { ImageImportError, type SvgSanitizer } from '@devella/core';
import createDOMPurify, { type Config, type DOMPurify, type WindowLike } from 'dompurify';
import { cleanCss, isLocalRef, onlyLocalUrls } from './svg-css';

/** What the sanitizer needs from a window: DOMPurify's part, a serializer and a parser. */
export type SanitizerWindow = WindowLike & Pick<typeof globalThis, 'XMLSerializer' | 'DOMParser'>;

const SVG_NS = 'http://www.w3.org/2000/svg';
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';

const CONFIG = {
  USE_PROFILES: { svg: true, svgFilters: true },
  // DOMPurify drops `<use>` whatever it points at; it is kept here, and the pass below lets it
  // point only inside the document.
  ADD_TAGS: ['use'],
  FORBID_TAGS: ['foreignObject', 'script'],
  RETURN_DOM_FRAGMENT: true,
} satisfies Config;

// A picture embedded as a data URL: only raster formats, which carry no references of their own.
const SAFE_RASTER = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]*$/i;
const RASTER_HOSTS = new Set(['image', 'feImage']);
const SCRIPT_URL = /^(?:javascript|vbscript):/i;

// Not drawn themselves, nor their content unless something refers to it.
const NOT_DRAWN = new Set([
  'defs',
  'symbol',
  'clipPath',
  'mask',
  'pattern',
  'marker',
  'filter',
  'linearGradient',
  'radialGradient',
  'title',
  'desc',
  'metadata',
  'style',
]);
// Draw only through what they hold.
const GROUPS = new Set(['svg', 'g', 'a', 'switch']);

// `value` without spaces and control characters, which URL parsers skip inside a scheme.
const squeezed = (value: string): string =>
  [...value].filter((c) => c.charCodeAt(0) > 0x20).join('');

/** Whether a link attribute (`href`, `xlink:href`, `src`) of `el` may keep `value`. */
function linkAllowed(el: Element, value: string): boolean {
  return isLocalRef(value) || (RASTER_HOSTS.has(el.localName) && SAFE_RASTER.test(value.trim()));
}

/** Cleans `el`'s attributes and style; returns false when `el` has to go. */
function cleanElement(el: Element): boolean {
  // An animation that would change a link (`<set attributeName="href" to="javascript:…">`).
  if (/href$/i.test(el.getAttribute('attributeName') ?? '')) return false;
  if (el.localName === 'style') {
    const css = cleanCss(el.textContent ?? '');
    if (!css) return false;
    el.textContent = css;
  }
  for (const attr of [...el.attributes]) {
    if (attr.namespaceURI === XMLNS_NS) continue;
    const name = attr.localName.toLowerCase();
    const value = attr.value;
    let kept: string | null = value;
    if (name === 'style') kept = cleanCss(value) || null;
    else if (name === 'href' || name === 'src') kept = linkAllowed(el, value) ? value : null;
    else if (!onlyLocalUrls(value) || SCRIPT_URL.test(squeezed(value))) kept = null;
    if (kept === null) el.removeAttributeNode(attr);
    else if (kept !== value) attr.value = kept;
  }
  // A `<use>` with nothing left to point at.
  return el.localName !== 'use' || [...el.attributes].some((a) => a.localName === 'href');
}

/** Whether `el` holds something that draws. */
function draws(el: Element): boolean {
  for (const child of el.children) {
    if (NOT_DRAWN.has(child.localName)) continue;
    if (!GROUPS.has(child.localName) || draws(child)) return true;
  }
  return false;
}

const unusable = () => new ImageImportError('svg-unusable');

/**
 * An `SvgSanitizer` built on DOMPurify (SVG and SVG filter profiles). Removes scripts, event
 * handlers, `foreignObject`, animations of links, and every outside reference: `href` and
 * `xlink:href` other than `#id` (a picture may also be a `data:image/…` raster), `url(…)` other
 * than `url(#id)` in attributes and CSS, and `@import`. Refuses, with the `svg-unusable` problem,
 * a file whose result is not a single `<svg>` root or draws nothing. Uses `view` (the page's
 * window by default, looked up at the first call), and refuses every SVG where it has no DOM.
 */
export function domPurifySvgSanitizer(view?: SanitizerWindow): SvgSanitizer {
  let purify: DOMPurify | null = null;
  return (svg) => {
    const win = view ?? (globalThis.window as SanitizerWindow | undefined);
    purify ??= createDOMPurify(win);
    // Without a DOM, DOMPurify hands the text back as it is: never let that through.
    if (!win || !purify.isSupported) throw new ImageImportError('no-sanitizer');
    const fragment = purify.sanitize(svg, CONFIG);
    const roots = fragment ? [...fragment.children] : [];
    const root = roots[0];
    if (roots.length !== 1 || root?.namespaceURI !== SVG_NS || root.localName !== 'svg') {
      throw unusable();
    }
    if (!cleanElement(root)) throw unusable();
    for (const el of [...root.querySelectorAll('*')]) {
      if (!cleanElement(el)) el.remove();
    }
    if (!draws(root)) throw unusable();
    const text = new win.XMLSerializer().serializeToString(root);
    // What is stored has to read back as an SVG document.
    const parsed = new win.DOMParser().parseFromString(text, 'image/svg+xml');
    const back = parsed.documentElement;
    if (back.namespaceURI !== SVG_NS || back.localName !== 'svg') throw unusable();
    if (parsed.getElementsByTagNameNS('*', 'parsererror').length > 0) throw unusable();
    return text;
  };
}

/** The sanitizer `<devella-canvas>` uses unless the host gives its own. */
export const defaultSvgSanitizer: SvgSanitizer = domPurifySvgSanitizer();
