// The selection overlay: outlines around selected elements, handles, the selection box, alignment
// guides and the angle or size while turning or resizing. Drawn into the scene's `overlay` layer,
// in world coordinates with every size divided by the zoom, so it keeps its screen size.

import { type ConnectPreview, plusNodes, previewNode } from '../connect/overlay';
import type { Translate } from '../i18n';
import { lassoNode } from '../lasso/overlay';
import { type BindHint, bindHintNode } from '../lines/overlay';
import type { Document } from '../model';
import {
  type Box,
  cornersOf,
  isLine,
  localBox,
  type Point,
  rotationOf,
  worldBox,
} from '../model/geometry';
import { h, num, patchChildren, type SvgNode, toDom } from '../render/svg';
import { type RulePreview, rulePreviewNodes } from '../ruled/preview';
import type { Frozen } from '../store';
import type { TableCell } from '../table/active-cell';
import type { TableDrop } from '../table/grip-drag';
import type { GripsShown } from '../table/grips';
import { activeCellNode, dropNode, gripNodes } from '../table/overlay';
import { groupFrameNodes } from './group-overlay';
import { elementsById, originOf } from './hit';
import type { Guide } from './snap';
import { handlePoints, OUTLINE_GAP } from './transform';

const SELECT = '#007aff';
const SELECT_SOFT = 'rgba(0, 122, 255, 0.1)';
const GUIDE = '#e8395f';
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif";

/** What the select tool is doing, as far as the overlay shows it. */
export interface ToolOverlay {
  /** Moving, turning, dragging a + button or a table's grip hides the handles. */
  mode?: 'move' | 'resize' | 'rotate' | 'marquee' | 'connect' | 'lasso' | 'reorder';
  /** The selection box being dragged, in world coordinates. */
  marquee?: Box;
  /** The loop a lasso is drawing, in world coordinates. */
  lasso?: readonly Point[];
  /** The box a text or note tool drag will make, in world coordinates. */
  place?: Box;
  guides?: readonly Guide[];
  /** The element being resized or turned: its size or angle is shown under it. */
  target?: string;
  /** The block (or table row) a line end being drawn or dragged will attach to. */
  bind?: BindHint;
  /** A + button being dragged: the connector it will make. */
  connect?: ConnectPreview;
  /** Text on ruled paper: the rule it will sit on. */
  rule?: RulePreview;
  /** A table's row or column dragged by its grip: where it will land. */
  drop?: TableDrop;
}

export interface OverlayInput {
  doc: Frozen<Document>;
  ids: readonly string[];
  zoom: number;
  tool: ToolOverlay;
  /** The selected table's active cell, highlighted. */
  cell?: TableCell | null;
  /** The selected table's grips that show. */
  grips?: GripsShown | null;
}

/** The overlay's content, without a DOM. */
export function renderOverlay(input: OverlayInput, t: Translate): SvgNode[] {
  const { doc, ids, zoom: z, tool } = input;
  const byId = elementsById(doc);
  const out: SvgNode[] = [];
  const line = 1.5 / z;
  const pad = OUTLINE_GAP / z;

  for (const id of ids) {
    const el = byId.get(id);
    // A single line shows its two end handles instead of a box.
    if (!el || (isLine(el) && ids.length === 1)) continue;
    const origin = originOf(doc, el);
    const look = {
      'data-selected': id,
      fill: 'none',
      stroke: SELECT,
      'stroke-width': num(line),
      'stroke-dasharray': el.locked ? `${num(4 / z)} ${num(3 / z)}` : undefined,
    };
    if (rotationOf(el)) {
      const points = cornersOf(el, origin, pad)
        .map((p) => `${num(p.x)},${num(p.y)}`)
        .join(' ');
      out.push(h('polygon', { ...look, points }));
    } else {
      const b = worldBox(el, origin);
      out.push(
        h('rect', {
          ...look,
          x: b.x - pad,
          y: b.y - pad,
          width: b.width + 2 * pad,
          height: b.height + 2 * pad,
          rx: num(3 / z),
        }),
      );
    }
  }

  // A multi-selection's frame, which scales and turns it all; hidden while it moves.
  if (ids.length > 1 && tool.mode !== 'move' && tool.mode !== 'lasso') {
    out.push(...groupFrameNodes(doc, ids, z));
  }

  const single = ids.length === 1 ? byId.get(ids[0] as string) : undefined;
  const busy =
    tool.mode === 'move' ||
    tool.mode === 'rotate' ||
    tool.mode === 'connect' ||
    tool.mode === 'reorder';
  const cell = input.cell && !tool.mode ? activeCellNode(doc, input.cell, z) : null;
  if (cell) out.push(cell);
  const grips = input.grips && !tool.mode ? gripNodes(doc, ids, input.grips, z) : null;
  if (grips) out.push(grips);
  const drop = tool.drop && dropNode(doc, tool.drop, z);
  if (drop) out.push(drop);
  if (single && !busy) {
    for (const { handle, at } of handlePoints(single, originOf(doc, single), z)) {
      const common = {
        'data-handle': handle,
        fill: '#ffffff',
        stroke: SELECT,
        'stroke-width': num(1.4 / z),
      };
      if (handle === 'rotate') {
        const k = 2.6 / z;
        out.push(
          h('circle', { ...common, cx: at.x, cy: at.y, r: num(6 / z) }),
          h('path', {
            fill: 'none',
            stroke: SELECT,
            'stroke-width': num(1.1 / z),
            'stroke-linecap': 'round',
            d: `M${num(at.x + k)} ${num(at.y)}A${num(k)} ${num(k)} 0 1 1 ${num(at.x)} ${num(at.y - k)}`,
          }),
        );
      } else if (handle === 'bend') {
        // Filled, so it reads as a different kind of handle from the line's ends.
        out.push(
          h('circle', {
            ...common,
            fill: SELECT,
            stroke: '#ffffff',
            cx: at.x,
            cy: at.y,
            r: num(4.5 / z),
          }),
        );
      } else {
        const r = handle === 'start' || handle === 'end' ? 5 : 4.5;
        out.push(h('circle', { ...common, cx: at.x, cy: at.y, r: num(r / z) }));
      }
    }
  }
  // A shape's or note's + buttons, which add connected blocks; hidden while a drag runs.
  if (single && !tool.mode) out.push(...plusNodes(single, originOf(doc, single), z));
  const preview = tool.connect && previewNode(doc, tool.connect, z);
  if (preview) out.push(preview);

  if (tool.marquee) {
    const m = tool.marquee;
    out.push(
      h('rect', {
        'data-marquee': '',
        x: m.x,
        y: m.y,
        width: m.width,
        height: m.height,
        fill: SELECT_SOFT,
        stroke: SELECT,
        'stroke-width': num(1.25 / z),
      }),
    );
  }

  const loop = tool.lasso && lassoNode(tool.lasso, z);
  if (loop) out.push(loop);

  if (tool.place) {
    const p = tool.place;
    out.push(
      h('rect', {
        'data-place': '',
        x: p.x,
        y: p.y,
        width: p.width,
        height: p.height,
        fill: 'none',
        stroke: SELECT,
        'stroke-width': num(1.25 / z),
        'stroke-dasharray': `${num(5 / z)} ${num(4 / z)}`,
      }),
    );
  }

  for (const guide of tool.guides ?? []) out.push(renderGuide(guide, z));
  if (tool.rule) out.push(...rulePreviewNodes(tool.rule, z));

  const hint = tool.bind && bindHintNode(doc, tool.bind, z);
  if (hint) out.push(hint);

  const target = tool.target === undefined ? undefined : byId.get(tool.target);
  if (target && (tool.mode === 'rotate' || tool.mode === 'resize')) {
    let text: string;
    let value: string;
    if (tool.mode === 'rotate') {
      const angle = Math.round(rotationOf(target));
      text = t('selection.angle', { angle });
      value = String(angle);
    } else if (isLine(target)) {
      const length = Math.round(Math.hypot(target.width, target.height));
      text = t('selection.length', { length });
      value = String(length);
    } else {
      const b = localBox(target);
      text = t('selection.size', { width: Math.round(b.width), height: Math.round(b.height) });
      value = `${Math.round(b.width)}x${Math.round(b.height)}`;
    }
    out.push(pill(worldBox(target, originOf(doc, target)), text, z, tool.mode, value));
  }

  return out;
}

function renderGuide(guide: Guide, z: number): SvgNode {
  const k = 3.5 / z;
  const segment = (x1: number, y1: number, x2: number, y2: number) => h('line', { x1, y1, x2, y2 });
  const lines: SvgNode[] = [];
  if (guide.axis === 'x') {
    lines.push(segment(guide.at, guide.from, guide.at, guide.to));
    for (const y of guide.marks) {
      lines.push(segment(guide.at - k, y - k, guide.at + k, y + k));
      lines.push(segment(guide.at - k, y + k, guide.at + k, y - k));
    }
  } else {
    lines.push(segment(guide.from, guide.at, guide.to, guide.at));
    for (const x of guide.marks) {
      lines.push(segment(x - k, guide.at - k, x + k, guide.at + k));
      lines.push(segment(x - k, guide.at + k, x + k, guide.at - k));
    }
  }
  return h(
    'g',
    {
      'data-guide': `${guide.axis}:${num(guide.at)}`,
      stroke: GUIDE,
      'stroke-width': num(1 / z),
      fill: 'none',
    },
    lines,
  );
}

// A label under the element: its angle while turning, its size while resizing.
function pill(b: Box, text: string, z: number, kind: string, value: string): SvgNode {
  const width = (text.length * 6.6 + 14) / z;
  const height = 18 / z;
  const cx = b.x + b.width / 2;
  const y = b.y + b.height + 10 / z;
  return h('g', { [`data-${kind === 'rotate' ? 'angle' : 'size'}`]: value }, [
    h('rect', {
      x: cx - width / 2,
      y,
      width,
      height,
      rx: num(4 / z),
      fill: SELECT,
    }),
    h(
      'text',
      {
        x: cx,
        y: y + 12.6 / z,
        'font-size': num(11 / z),
        'font-family': FONT,
        'font-weight': 600,
        'text-anchor': 'middle',
        fill: '#ffffff',
      },
      [text],
    ),
  ]);
}

/**
 * Keeps the overlay layer in step with the selection and the tool. Redraws only when what it
 * shows changed, so a pan with a selection costs nothing here; the scene is never redrawn for it.
 */
export class OverlayView {
  readonly #layer: SVGElement;
  readonly #t: Translate;
  #last: OverlayInput | null = null;

  constructor(layer: SVGElement, t: Translate) {
    this.#layer = layer;
    this.#t = t;
    layer.setAttribute('pointer-events', 'none');
  }

  update(input: OverlayInput): void {
    const last = this.#last;
    if (
      last &&
      last.ids === input.ids &&
      last.zoom === input.zoom &&
      last.tool === input.tool &&
      last.cell === input.cell &&
      last.grips === input.grips &&
      (input.ids.length === 0 ||
        (last.doc.elements === input.doc.elements &&
          last.doc.sheets === input.doc.sheets &&
          last.doc.layout === input.doc.layout))
    ) {
      return;
    }
    // Nothing to show, before and after: no DOM work (a pan or zoom with no selection).
    const empty = (i: OverlayInput) =>
      i.ids.length === 0 &&
      !i.tool.marquee &&
      !i.tool.lasso &&
      !i.tool.place &&
      !i.tool.guides?.length &&
      !i.tool.bind &&
      !i.tool.connect &&
      !i.tool.rule;
    this.#last = input;
    if (last && empty(last) && empty(input)) return;
    const layer = this.#layer;
    const nodes = renderOverlay(input, this.#t);
    // A zoom resizes the outline and handles in the same nodes (see patchDom).
    if (patchChildren(layer, nodes)) return;
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    const doc = layer.ownerDocument;
    for (const node of nodes) layer.appendChild(toDom(node, doc));
  }

  clear(): void {
    const layer = this.#layer;
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    this.#last = null;
  }
}
