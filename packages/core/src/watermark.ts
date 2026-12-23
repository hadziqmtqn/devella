// The Devella watermark: "made with Devella", bottom-right, linking to the project.
//
// A product rule keeps it on every canvas and in every export, in the same corner, at a
// legible size. So no editor option, style or API turns it off: the editor mounts it
// unconditionally, and its own styles live in a closed shadow root where host CSS cannot reach.

import { type Tone, toneOfColor } from './color';
import { createTranslator, type Translate } from './i18n';
import { insetCss, type ResolvedUiInsets, resolveInsets } from './insets';
import type { Document } from './model';
import type { Box } from './model/geometry';
import { surfaceToneAt } from './render/surface';
import { h, num, type SvgNode } from './render/svg';
import { backgroundTone, watchTheme } from './render/theme';
import type { Frozen } from './store';
import { UI_FONT } from './text/measure';

/** The product name. A name, not UI text: it is not translated and no option replaces it. */
export const WATERMARK_NAME = 'Devella';
/** Where the watermark links to. */
export const WATERMARK_HREF = 'https://github.com/hadziqmtqn/devella';

// Keyed by the tone of what the watermark sits on; the ink is the opposite.
const INK: Record<Tone, string> = { light: '#2b2840', dark: '#ecebf6' };
/** Distance from the right and bottom edges, in px. */
const MARGIN = 16;
const OPACITY = 0.5;
// The spec asks for a handwriting font at about 12 px. Caveat runs small, so 18 px Caveat reads
// about as large as 12 px of a sans serif.
const NAME_SIZE = 18;
const LABEL_SIZE = 11;
// The link's padding and the gap between "made with" and the name, px. On screen they are CSS;
// export draws the text where the screen does, so it adds them up itself.
const PAD_X = 4;
const PAD_Y = 2;
const GAP = 5;
// On screen the name sits in an 18 px line box (line-height 1) with its baseline 3 px above the
// box's bottom (Caveat's metrics; measured the same in Blink, Gecko and WebKit). The label's
// baseline is aligned to it and stays higher, so the name sets where the baseline is.
const NAME_BELOW_BASELINE = 3;
// Caveat is bundled (see fonts.ts) and registered when the editor mounts. While it loads, or if
// a host's replacement fails to, a locally installed handwriting font stands in.
const HAND_FONT = `Caveat, 'Patrick Hand', 'Segoe Print', 'Bradley Hand', 'Chalkboard SE', cursive`;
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
        // Where the screen's text is: in from the margin by the padding, on the name's baseline.
        x: num(frame.x + frame.width - MARGIN - PAD_X),
        y: num(frame.y + frame.height - MARGIN - PAD_Y - NAME_BELOW_BASELINE),
        'text-anchor': 'end',
        fill: INK[tone],
        'fill-opacity': OPACITY,
      },
      [
        label
          ? h('tspan', { 'font-family': UI_FONT, 'font-size': LABEL_SIZE, 'font-weight': 500 }, [
              label,
            ])
          : null,
        h(
          'tspan',
          {
            'font-family': HAND_FONT,
            'font-size': NAME_SIZE,
            'font-weight': 600,
            dx: label ? GAP : undefined,
          },
          [WATERMARK_NAME],
        ),
      ],
    ),
  ]);
}

// Rules in a shadow root marked !important beat every rule outside it, inline styles included,
// so host CSS cannot hide, move, shrink or fade the watermark. `color-scheme: only light` does the
// same for a browser that darkens pages by itself (Android's dark mode): the ink is picked for what
// is under it, and turned light it would vanish on white paper.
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
  gap: ${GAP}px;
  padding: ${PAD_Y}px ${PAD_X}px;
  border-radius: 6px;
  color: ${INK.light};
  color-scheme: only light;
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

// The least room the watermark needs in from the far edge, px, so that no inset pushes it out of
// the editor (rule 8): about its width with "made with", and its height, plus the margin.
const KEEP_WIDTH = 140;
const KEEP_HEIGHT = 40;

/** The rule that moves the watermark in from its corner by `insets`; it stays inside the editor. */
export function watermarkPlace(insets: ResolvedUiInsets): string {
  const at = (side: 'right' | 'bottom', keep: number) =>
    `min(calc(${MARGIN}px + ${insetCss(insets, side)}), max(${MARGIN}px, calc(100% - ${keep}px)))`;
  return `:host { inset: auto ${at('right', KEEP_WIDTH)} ${at('bottom', KEEP_HEIGHT)} auto !important; }`;
}

interface ScreenSize {
  width: number;
  height: number;
}

export interface MountedWatermark {
  /** Moves it in from its corner by `insets` (a host's bar, the safe areas). */
  setInsets(insets: ResolvedUiInsets): void;
  /**
   * Follows what is under the watermark: the topmost page's paper (or cover) at its spot on a
   * canvas of `size`, else the desk; while reading, page `readingId`'s paper. Cheap to call on
   * every frame: it works the tone out only when something it depends on changed, and writes
   * `data-tone` only when the tone changes.
   */
  update(doc: Frozen<Document>, size?: ScreenSize | null, readingId?: string | null): void;
  destroy(): void;
}

// Where the tone is read: about the middle of the watermark ("made with Devella" is about
// 110 × 22 px), in px in from its own right and bottom edges.
const SAMPLE_RIGHT = 55;
const SAMPLE_BOTTOM = 11;

/**
 * Puts the watermark over `canvas`, in `container`. Called by `createEditor`, so every adapter
 * gets it. Its tone follows what is under it: a page's paper or cover, else the desk. The desk's
 * tone is the document's canvas colour or, with no colour set (the canvas follows the theme), the
 * background behind the canvas.
 */
export function mountWatermark(
  container: HTMLElement,
  canvas: SVGSVGElement,
  t: Translate,
  insets: ResolvedUiInsets = resolveInsets(undefined),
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
  // In the closed shadow root like the rest, where no host CSS reaches it.
  const place = doc.createElement('style');
  place.textContent = watermarkPlace(insets);
  shadow.append(style, link, place);
  container.append(host);

  let tone: Tone | null = null;
  const setTone = (next: Tone) => {
    if (next === tone) return;
    tone = next;
    link.setAttribute('data-tone', next);
    // Mirrored for hosts and tests to read; styling uses the link's copy, out of their reach.
    host.setAttribute('data-tone', next);
  };

  // The desk's tone is read again only when the canvas colour or the theme changes: the theme's
  // background is a computed style, too dear to read on every frame of a pan.
  let canvasColor: string | null | undefined;
  let deskTone: Tone = 'light';
  const readDesk = () => {
    const fromDoc = canvasColor ? toneOfColor(canvasColor) : null;
    deskTone = fromDoc ?? (win ? backgroundTone(canvas, win) : 'light');
  };

  // What the tone was last worked out from. A document's parts are replaced, never changed in
  // place, so comparing them by identity says whether anything under the watermark may have moved.
  let shown: Frozen<Document> | null = null;
  let size: ScreenSize | null = null;
  let readingId: string | null = null;
  // Its distance from the canvas's right and bottom edges, px; read again when they may have changed.
  let corner = { right: MARGIN, bottom: MARGIN };
  const readCorner = () => {
    const at = win?.getComputedStyle?.(host);
    const px = (value: string | undefined) => {
      const n = Number.parseFloat(value ?? '');
      return Number.isFinite(n) ? n : MARGIN;
    };
    corner = { right: px(at?.right), bottom: px(at?.bottom) };
  };
  let seen: readonly unknown[] = [];
  const refresh = (force = false) => {
    const key = [
      shown?.sheets,
      shown?.layout,
      shown?.viewport,
      size?.width,
      size?.height,
      readingId,
      deskTone,
    ];
    if (!force && key.every((part, i) => part === seen[i])) return;
    seen = key;
    if (!shown || !size) {
      setTone(deskTone);
      return;
    }
    const screen = {
      x: size.width - corner.right - SAMPLE_RIGHT,
      y: size.height - corner.bottom - SAMPLE_BOTTOM,
    };
    setTone(surfaceToneAt(shown, { viewport: shown.viewport, screen, deskTone, readingId }));
  };

  // A theme switch can change the background behind a canvas that follows the theme.
  const unwatch = watchTheme(canvas, () => {
    readDesk();
    refresh(true);
  });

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
    setInsets(next) {
      place.textContent = watermarkPlace(next);
      readCorner();
      refresh(true);
    },
    update(document, canvasSize = null, reading = null) {
      if (document.canvas.color !== canvasColor) {
        canvasColor = document.canvas.color;
        readDesk();
      }
      shown = document;
      if (canvasSize && canvasSize !== size) readCorner();
      size = canvasSize;
      readingId = reading;
      refresh();
    },
    destroy() {
      observer?.disconnect();
      unwatch();
      host.remove();
    },
  };
}
