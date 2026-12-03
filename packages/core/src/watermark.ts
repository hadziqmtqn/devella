// The Devella watermark: "made with Devella", bottom-right, linking to the project.
//
// NOTICE (AGPLv3 section 7(b)) requires it on every canvas and in every export, in the same
// corner, at a legible size. So no editor option, style or API turns it off: the editor mounts it
// unconditionally, and its own styles live in a closed shadow root where host CSS cannot reach.

import { createTranslator, type Translate } from './i18n';
import type { Document } from './model';
import type { Box } from './model/geometry';
import { h, num, type SvgNode } from './render/svg';
import type { Frozen } from './store';

/** The product name. A name, not UI text: it is not translated and no option replaces it. */
export const WATERMARK_NAME = 'Devella';
/** Where the watermark links to. */
export const WATERMARK_HREF = 'https://github.com/hadziqmtqn/devella';

/** Brightness of what the watermark sits on; the ink is the opposite. */
export type Tone = 'light' | 'dark';

const INK: Record<Tone, string> = { light: '#2b2840', dark: '#ecebf6' };
/** Distance from the right and bottom edges, in px. */
const MARGIN = 16;
const OPACITY = 0.5;
// The spec asks for a handwriting font at about 12 px. Caveat runs small, so 18 px Caveat reads
// about as large as 12 px of a sans serif.
const NAME_SIZE = 18;
const LABEL_SIZE = 11;
// Caveat is bundled (see fonts.ts) and registered when the editor mounts. While it loads, or if
// a host's replacement fails to, a locally installed handwriting font stands in.
const HAND_FONT = `Caveat, 'Patrick Hand', 'Segoe Print', 'Bradley Hand', 'Chalkboard SE', cursive`;
const UI_FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, system-ui, sans-serif`;
// Canvas colours darker than this get light ink (same threshold as the prototype).
const DARK_BELOW = 0.2;

/** A CSS colour (hex, or `rgb()` / `rgba()` as browsers compute it) as RGBA 0–255, alpha 0–1. */
function parseColor(color: string): [number, number, number, number] | null {
  const value = color.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
    const [r, g, b, a = 255] = (full.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16));
    return [r ?? 0, g ?? 0, b ?? 0, a / 255];
  }
  const rgb = /^rgba?\(([^)]*)\)$/.exec(value)?.[1];
  if (!rgb) return null;
  const parts = rgb.split(/[\s,/]+/).filter(Boolean);
  const channel = (part: string | undefined, max: number) => {
    if (part === undefined) return max;
    const n = Number.parseFloat(part);
    return part.endsWith('%') ? (n / 100) * max : n;
  };
  const [r, g, b] = parts.slice(0, 3).map((part) => channel(part, 255));
  if (r === undefined || g === undefined || b === undefined || parts.length < 3) return null;
  if ([r, g, b].some(Number.isNaN)) return null;
  return [r, g, b, channel(parts[3], 1)];
}

function luminance([r, g, b]: [number, number, number, number]): number {
  const linear = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** The tone of an opaque colour, or `null` for transparent or unreadable colours. */
export function toneOfColor(color: string): Tone | null {
  const rgba = parseColor(color);
  if (!rgba || rgba[3] === 0) return null;
  return luminance(rgba) < DARK_BELOW ? 'dark' : 'light';
}

/**
 * The watermark as an SVG node, without a DOM, at the bottom-right of `frame` (in the export's
 * own coordinates). Export draws it last, on top of everything.
 */
export function renderWatermark(
  frame: Box,
  tone: Tone,
  t: Translate = createTranslator(),
): SvgNode {
  const label = t('watermark.madeWith');
  return h('a', { 'data-layer': 'watermark', href: WATERMARK_HREF, target: '_blank' }, [
    h(
      'text',
      {
        x: num(frame.x + frame.width - MARGIN),
        y: num(frame.y + frame.height - MARGIN),
        'text-anchor': 'end',
        fill: INK[tone],
        'fill-opacity': OPACITY,
      },
      [
        label
          ? h('tspan', { 'font-family': UI_FONT, 'font-size': LABEL_SIZE, 'font-weight': 500 }, [
              `${label} `,
            ])
          : null,
        h('tspan', { 'font-family': HAND_FONT, 'font-size': NAME_SIZE, 'font-weight': 600 }, [
          WATERMARK_NAME,
        ]),
      ],
    ),
  ]);
}

// Rules in a shadow root marked !important beat every rule outside it, inline styles included,
// so host CSS cannot hide, move, shrink or fade the watermark.
const STYLE = `
:host {
  all: initial !important;
  display: block !important;
  position: absolute !important;
  inset: auto ${MARGIN}px ${MARGIN}px auto !important;
  z-index: 2147483647 !important;
  margin: 0 !important;
  padding: 0 !important;
  width: auto !important;
  height: auto !important;
  visibility: visible !important;
  opacity: 1 !important;
  transform: none !important;
  filter: none !important;
  clip-path: none !important;
  mask: none !important;
  pointer-events: none !important;
  user-select: none !important;
  -webkit-user-select: none !important;
}
a {
  display: flex;
  align-items: baseline;
  gap: 5px;
  padding: 2px 4px;
  border-radius: 6px;
  color: ${INK.light};
  opacity: ${OPACITY};
  font: 600 ${NAME_SIZE}px/1 ${HAND_FONT};
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  pointer-events: auto;
  -webkit-tap-highlight-color: transparent;
}
a[data-tone='dark'] { color: ${INK.dark}; }
a:hover { opacity: 0.8; }
a:focus-visible { opacity: 1; outline: 2px solid currentColor; outline-offset: 1px; }
.label { font: 500 ${LABEL_SIZE}px/1 ${UI_FONT}; }
@media (max-width: 380px) { .label { display: none; } }
@media (forced-colors: active) { a { color: LinkText; opacity: 1; } }
`;

export interface MountedWatermark {
  /** Follows the document's canvas colour. Cheap to call on every draw. */
  update(doc: Frozen<Document>): void;
  destroy(): void;
}

// The colour behind the canvas: the first opaque background from `node` up, crossing shadow roots.
function backgroundTone(node: Node | null, win: Window): Tone {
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

/**
 * Puts the watermark over `canvas`, in `container`. Called by `createEditor`, so every adapter
 * gets it. Its tone follows the document's canvas colour; with no colour set (the canvas follows
 * the theme), it follows the background behind the canvas.
 */
export function mountWatermark(
  container: HTMLElement,
  canvas: SVGSVGElement,
  t: Translate,
): MountedWatermark {
  const doc = container.ownerDocument;
  const win = doc.defaultView;
  if (win && win.getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
  }

  const host = doc.createElement('div');
  host.setAttribute('data-devella-watermark', '');
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const link = doc.createElement('a');
  link.setAttribute('href', WATERMARK_HREF);
  link.setAttribute('target', '_blank');
  link.setAttribute('rel', 'noopener noreferrer');
  link.setAttribute('aria-label', t('watermark.linkLabel', { name: WATERMARK_NAME }));
  link.setAttribute('data-tone', 'light');
  const label = doc.createElement('span');
  label.setAttribute('class', 'label');
  label.textContent = t('watermark.madeWith');
  const name = doc.createElement('span');
  name.textContent = WATERMARK_NAME;
  link.append(label, name);
  shadow.append(style, link);
  container.append(host);

  let canvasColor: string | null | undefined;
  let tone: Tone | null = null;
  const setTone = (next: Tone) => {
    if (next === tone) return;
    tone = next;
    link.setAttribute('data-tone', next);
    // Mirrored for hosts and tests to read; styling uses the link's copy, out of their reach.
    host.setAttribute('data-tone', next);
  };
  const refresh = () => {
    const fromDoc = canvasColor ? toneOfColor(canvasColor) : null;
    setTone(fromDoc ?? (win ? backgroundTone(canvas, win) : 'light'));
  };

  // A theme switch can change the background behind a canvas that follows the theme.
  const scheme = win?.matchMedia?.('(prefers-color-scheme: dark)');
  scheme?.addEventListener('change', refresh);

  // Put it back if something takes it out while the editor is still mounted.
  const Observer = win?.MutationObserver;
  const observer = Observer
    ? new Observer(() => {
        if (host.parentNode !== container && canvas.parentNode === container) {
          container.append(host);
        }
      })
    : null;
  observer?.observe(container, { childList: true });

  return {
    update(document) {
      if (document.canvas.color === canvasColor) return;
      canvasColor = document.canvas.color;
      refresh();
    },
    destroy() {
      observer?.disconnect();
      scheme?.removeEventListener('change', refresh);
      host.remove();
    },
  };
}
