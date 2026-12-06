// Text boxes and sticky notes as SVG: rich text laid out by core (richtext/layout.ts) and drawn by
// richtext/render.ts, so the editor and an SVG export look the same.

import { AS_CHOSEN, type Palette, toneOfColor } from '../color';
import type { NoteElement, TextElement, TextStyle } from '../model';
import { type Box, centerOf, rotationOf } from '../model/geometry';
import { richTextNode } from '../richtext/render';
import type { Frozen } from '../store';
import { blockLayout, noteBox, textBox } from '../text/blocks';
import type { TextLayout } from '../text/layout';
import { fontFamily } from '../text/measure';
import type { RenderContext } from './scene';
import { h, num, type SvgNode } from './svg';

/** Ink for `color: 'auto'`: dark on paper and light canvases, light on dark ones. */
export const INK: Readonly<{ dark: string; light: string }> = Object.freeze({
  dark: '#2b2840',
  light: '#ecebf3',
});

/** The automatic ink on a surface of `color` (paper, canvas or card): light when it is dark. */
export function inkOn(color: string | null | undefined): string {
  return toneOfColor(color ?? '') === 'dark' ? INK.light : INK.dark;
}

/** `style` with its colour as `palette` shows it (`auto` stays, for `--devella-ink`). */
export function shownStyle(style: Frozen<TextStyle>, palette: Palette): Frozen<TextStyle> {
  if (style.color === 'auto') return style;
  const color = palette.ink(style.color);
  return color === style.color ? style : { ...style, color };
}

/**
 * A sticky note's text colour: its own (as `palette` shows it), or for `auto`, the ink that reads
 * on its card as drawn: dark on a pastel card, light on its dark tone on a dark canvas.
 */
export function noteInk(el: Frozen<NoteElement>, palette: Palette = AS_CHOSEN): string {
  return el.style.color === 'auto' ? inkOn(palette.fill(el.color)) : palette.ink(el.style.color);
}

/**
 * `auto` ink comes from `--devella-ink`, which each sheet sets from its paper and the canvas from
 * its colour or the theme, so a block keeps its drawing when it moves to another surface.
 */
export const AUTO_FILL: string = `fill:var(--devella-ink,${INK.dark})`;
/** The same for a stroke. */
export const AUTO_STROKE: string = `stroke:var(--devella-ink,${INK.dark})`;

/**
 * How the canvas and every export draw text. Chromium on Linux hints glyphs and rounds their
 * advances on screen but not in a picture drawn through `<img>`, so at 2× a line came out up to
 * 6 px shorter on screen than in its export. Unhinted, both draw glyphs where core's layout
 * measured them; macOS does not hint, so nothing changes there.
 */
export const TEXT_RENDERING = 'geometricPrecision';

/**
 * The editor's rule for text drawn in the scene: no hit testing and no selection. Core finds what
 * is under the pointer from the model (selection/hit.ts, richtext `checkAt` and `linkAt`), and
 * every listener sits on the `<svg>`, so events reach it all the same, from the card or the svg.
 * Hit testing a natural line means testing each turned letter: in Safari, panning with the pointer
 * resting on a natural note was heavy while the same pan over paper was smooth (#113). Only the
 * editor adds this rule; exports are unchanged.
 */
export const SCENE_TEXT_STYLE: string =
  '.devella-canvas [data-layer=world] text' +
  '{pointer-events:none;user-select:none;-webkit-user-select:none}';

/** A `style` attribute that sets the automatic ink for everything inside. */
export function inkStyle(color: string): string {
  return `--devella-ink:${color}`;
}

/**
 * Laid-out text as a `<text>` with a `<tspan>` per line, aligned in `box` (its left and width)
 * from `box.y`, the top of the first line. `auto` ink comes from `--devella-ink`.
 */
export function textNode(layout: TextLayout, style: Frozen<TextStyle>, box: Box): SvgNode {
  const anchor = style.align === 'center' ? 'middle' : style.align === 'right' ? 'end' : undefined;
  const x =
    style.align === 'center'
      ? box.x + box.width / 2
      : style.align === 'right'
        ? box.x + box.width
        : box.x;
  const auto = style.color === 'auto';
  return h(
    'text',
    {
      'data-text': '',
      'font-family': fontFamily(style.font),
      'font-size': style.fontSize,
      'text-anchor': anchor,
      fill: auto ? undefined : style.color,
      // Spaces are kept as typed, as the lines were measured.
      style: auto ? `white-space:pre;${AUTO_FILL}` : 'white-space:pre',
    },
    layout.lines.map((line, i) =>
      h('tspan', { x, y: box.y + layout.baseline + i * layout.lineHeight }, [line.text]),
    ),
  );
}

// Natural handwriting is seeded by the block's id (with each line's words); its letters stand
// upright while the view moves (motion.ts).
function naturalOf(
  el: Frozen<TextElement> | Frozen<NoteElement>,
  ctx: RenderContext | undefined,
): { natural?: string; upright?: boolean } {
  if (!el.style.natural) return {};
  return ctx?.moving ? { natural: el.id, upright: true } : { natural: el.id };
}

// Turns a block's drawing around the centre of its box.
function turned(el: Frozen<TextElement> | Frozen<NoteElement>, box: Box, nodes: SvgNode[]) {
  const rotation = rotationOf(el);
  const c = centerOf(box);
  const transform = rotation ? `rotate(${num(rotation)} ${num(c.x)} ${num(c.y)})` : undefined;
  return h('g', { transform }, nodes);
}

/**
 * A text box: its lines, wrapped at its width unless it follows its text. `palette`: the colours
 * of what it sits on (default as chosen); the scene passes it, as to every renderer.
 */
export function renderText(
  el: Frozen<TextElement>,
  ctx?: RenderContext,
  palette: Palette = AS_CHOSEN,
): SvgNode {
  const box = textBox(el);
  const style = shownStyle(el.style, palette);
  const options = { palette, checkStyle: el.checkStyle, ...naturalOf(el, ctx) };
  return turned(el, box, [richTextNode(blockLayout(el), style, box, options)]);
}

/**
 * A sticky note: a pastel card (a dark tone of it loose on a dark canvas), tape or a pin at the
 * top, and its text inside the padding.
 */
export function renderNote(
  el: Frozen<NoteElement>,
  ctx?: RenderContext,
  palette: Palette = AS_CHOSEN,
): SvgNode {
  const box = noteBox(el);
  const cx = box.x + box.width / 2;
  const pad = el.padding;
  const style = { ...el.style, color: noteInk(el, palette) };
  const inner = { x: box.x + pad, y: box.y + pad, width: Math.max(10, box.width - 2 * pad) };
  return turned(el, box, [
    h('rect', {
      'data-note': '',
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      rx: 6,
      fill: palette.fill(el.color),
      stroke: 'rgba(43, 40, 64, 0.1)',
      'stroke-width': 1,
    }),
    el.pinned ? pin(cx, box.y + 9) : tape(cx, box.y),
    // Links on the card keep their ink: the card is pale, or dark with light ink in a dark tone.
    richTextNode(
      blockLayout(el),
      style,
      { ...inner, height: box.height - 2 * pad },
      {
        palette: AS_CHOSEN,
        checkStyle: el.checkStyle,
        ...naturalOf(el, ctx),
      },
    ),
  ]);
}

// A strip of tape across the top edge, slightly turned.
function tape(cx: number, top: number): SvgNode {
  return h('rect', {
    'data-tape': '',
    x: cx - 26,
    y: top - 8,
    width: 52,
    height: 17,
    rx: 2,
    fill: '#ffffff',
    'fill-opacity': 0.6,
    transform: `rotate(-4 ${num(cx)} ${num(top)})`,
  });
}

// A red push pin with a soft shadow and a highlight.
function pin(cx: number, cy: number): SvgNode {
  return h('g', { 'data-pin': '' }, [
    h('ellipse', { cx: cx + 3, cy: cy + 5, rx: 8, ry: 4, fill: '#000000', 'fill-opacity': 0.16 }),
    h('circle', { cx, cy, r: 8.5, fill: '#e5484d' }),
    h('circle', {
      cx,
      cy,
      r: 8.5,
      fill: 'none',
      stroke: '#000000',
      'stroke-opacity': 0.18,
      'stroke-width': 1,
    }),
    h('circle', { cx: cx - 2.6, cy: cy - 2.8, r: 2.6, fill: '#ffffff', 'fill-opacity': 0.75 }),
  ]);
}
