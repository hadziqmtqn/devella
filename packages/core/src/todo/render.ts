// A to-do list as SVG, from `todoLayout`: a rounded card in its colour, the title, a progress bar
// with "done/total", each item with a round or square checkbox (checked ones green and their text
// faded), and in the editor a "+ Add task" row. Follows the prototype's `todoSvg`; no DOM.

import { createTranslator, type Translate } from '../i18n';
import { centerOf, rotationOf } from '../model/geometry';
import type { TodoElement } from '../model/types';
import type { RenderContext } from '../render/scene';
import { h, num, type SvgNode } from '../render/svg';
import { inkOn } from '../render/text';
import type { Frozen } from '../store/freeze';
import { type LayoutStyle, layoutText, type TextLayout } from '../text/layout';
import { fontFamily } from '../text/measure';
import { CHECK_COLOR, type TodoItemLayout, type TodoLayout, todoLayout } from './layout';

/** The colour of a to-do's text: its own, or for `auto`, dark on a light card, light on a dark one. */
export function todoInk(el: Frozen<TodoElement>): string {
  return el.style.color === 'auto' ? inkOn(el.color) : el.style.color;
}

// Numbers in a drawing made without the editor's translator (an export) are formatted in English.
let englishTranslator: Translate | null = null;
function english(): Translate {
  englishTranslator ??= createTranslator();
  return englishTranslator;
}

/** A to-do list card. `ctx.interactive` adds the "+ Add task" row, which only the editor draws. */
export function renderTodo(el: Frozen<TodoElement>, ctx: RenderContext): SvgNode {
  const L = todoLayout(el);
  const t = ctx.t ?? english();
  const ink = todoInk(el);
  const family = fontFamily(el.style.font);
  const { x, y } = el;
  const left = x + L.pad;

  const text = (layout: TextLayout, style: LayoutStyle, at: number, top: number, attrs = {}) =>
    h(
      'text',
      {
        'font-family': family,
        'font-size': style.fontSize,
        fill: ink,
        style: 'white-space:pre',
        ...attrs,
      },
      layout.lines.map((line, i) =>
        h('tspan', { x: at, y: top + layout.baseline + i * layout.lineHeight }, [line.text]),
      ),
    );

  const box = { x, y, width: el.width, height: L.height };
  const nodes: SvgNode[] = [
    h('rect', {
      'data-todo-card': '',
      ...box,
      rx: 14,
      fill: el.color,
      stroke: 'rgba(43, 40, 64, 0.1)',
      'stroke-width': 1,
    }),
    text(L.title, L.titleStyle, left, y + L.titleTop, { 'data-todo-title': '' }),
    progress(
      L,
      left,
      y + L.barTop,
      ink,
      family,
      t('todo.progress', { done: L.done, total: L.total }),
    ),
  ];

  const round = (el.checkStyle ?? 'bullet') === 'bullet';
  const stroke = Math.max(1.2, el.style.fontSize / 15);
  const seed = hash(el.id);
  L.items.forEach((item, i) => {
    nodes.push(
      check(item, x, y, i, round, ink, stroke, seed + i * 104729),
      text(item.text, L.itemStyle, left + L.indent, y + item.top, {
        'data-todo-item': i,
        'data-done': item.done ? '' : undefined,
        'fill-opacity': item.done ? 0.5 : undefined,
      }),
    );
  });

  if (ctx.interactive && ctx.t) {
    const label = layoutText(t('todo.addItem'), L.footStyle, null);
    const top = y + L.footTop + (L.footHeight - label.lineHeight) / 2;
    nodes.push(
      h('g', { 'data-todo-add': '', opacity: 0.5 }, [text(label, L.footStyle, left, top)]),
    );
  }

  const rotation = rotationOf(el);
  const c = centerOf(box);
  return h(
    'g',
    { transform: rotation ? `rotate(${num(rotation)} ${num(c.x)} ${num(c.y)})` : undefined },
    nodes,
  );
}

// The bar fills with the share of checked items; "done/total" sits right of it.
function progress(
  L: TodoLayout,
  left: number,
  top: number,
  ink: string,
  family: string,
  count: string,
): SvgNode {
  const share = L.total ? L.done / L.total : 0;
  return h('g', { 'data-todo-progress': '', 'data-done': L.done, 'data-total': L.total }, [
    h('rect', {
      x: left,
      y: top,
      width: L.barWidth,
      height: 6,
      rx: 3,
      fill: ink,
      'fill-opacity': 0.1,
    }),
    share > 0 &&
      h('rect', {
        'data-todo-bar': '',
        x: left,
        y: top,
        width: Math.max(6, L.barWidth * share),
        height: 6,
        rx: 3,
        fill: CHECK_COLOR,
      }),
    h(
      'text',
      {
        'data-todo-count': '',
        x: left + L.inner,
        y: top + 3 + L.footStyle.fontSize * 0.36,
        'font-family': family,
        'font-size': L.footStyle.fontSize,
        fill: ink,
        'fill-opacity': 0.6,
        'text-anchor': 'end',
      },
      [count],
    ),
  ]);
}

// A round box (a circle, filled green with a white tick when checked) or a square drawn by hand
// (a green tick over it when checked).
function check(
  item: TodoItemLayout,
  x: number,
  y: number,
  index: number,
  round: boolean,
  ink: string,
  stroke: number,
  seed: number,
): SvgNode {
  const s = item.check.size;
  const bx = x + item.check.x;
  const by = y + item.check.y;
  const line = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  let marks: SvgNode[];
  if (round) {
    const cx = bx + s / 2;
    const cy = by + s / 2;
    const r = s * 0.56;
    marks = item.done
      ? [
          h('circle', { cx, cy, r, fill: CHECK_COLOR }),
          h('path', {
            ...line,
            d: `M${pt(cx - r * 0.42, cy + r * 0.02)}L${pt(cx - r * 0.1, cy + r * 0.34)}L${pt(cx + r * 0.44, cy - r * 0.3)}`,
            stroke: '#ffffff',
            'stroke-width': stroke * 1.15,
          }),
        ]
      : [
          h('circle', {
            cx,
            cy,
            r,
            fill: 'none',
            stroke: ink,
            'stroke-opacity': 0.55,
            'stroke-width': stroke,
          }),
        ];
  } else {
    const random = rng(seed);
    const a = Math.max(0.4, s * 0.05);
    const corners: [number, number][] = [
      [bx, by],
      [bx + s, by],
      [bx + s, by + s],
      [bx, by + s],
    ].map(([px, py]) => [(px as number) + jitter(random, a), (py as number) + jitter(random, a)]);
    marks = [
      h('path', {
        ...line,
        d: handPolygon(corners, random, a),
        stroke: ink,
        'stroke-width': stroke,
      }),
    ];
    if (item.done) {
      const d =
        `M${pt(bx + s * 0.16, by + s * 0.5)}Q${pt(bx + s * 0.3, by + s * 0.6)} ${pt(bx + s * 0.42, by + s * 0.84)}` +
        `Q${pt(bx + s * 0.62, by + s * 0.3)} ${pt(bx + s * 1.08, by - s * 0.14)}`;
      marks.push(h('path', { ...line, d, stroke: CHECK_COLOR, 'stroke-width': stroke * 1.4 }));
    }
  }
  return h('g', { 'data-todo-check': index, 'data-done': item.done ? '' : undefined }, marks);
}

const pt = (px: number, py: number) => `${num(px)} ${num(py)}`;

// A closed outline through `points` whose sides bow a little, ending just past its start, as a
// pen would: the prototype's `handPolygon`.
function handPolygon(points: [number, number][], random: () => number, a: number): string {
  const [p0, p1] = points as [[number, number], [number, number]];
  let d = `M${pt(p0[0] + jitter(random, a), p0[1] + jitter(random, a))}`;
  for (let i = 0; i < points.length; i++) {
    const p = points[i] as [number, number];
    const q = points[(i + 1) % points.length] as [number, number];
    const mx = (p[0] + q[0]) / 2 + jitter(random, a * 1.3);
    const my = (p[1] + q[1]) / 2 + jitter(random, a * 1.3);
    d += `Q${pt(mx, my)} ${pt(q[0], q[1])}`;
  }
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
  const over = Math.min(9, len * 0.08);
  return `${d}L${pt(
    p0[0] + ((p1[0] - p0[0]) / len) * over + jitter(random, a * 0.5),
    p0[1] + ((p1[1] - p0[1]) / len) * over + jitter(random, a * 0.5),
  )}`;
}

const jitter = (random: () => number, a: number) => (random() * 2 - 1) * a;

// A small seeded generator (mulberry32), so a box is drawn the same way every time.
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let v = a;
    v = Math.imul(v ^ (v >>> 15), v | 1);
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

// FNV-1a: a seed from the element's id.
function hash(s: string): number {
  let v = 2166136261;
  for (let i = 0; i < s.length; i++) {
    v ^= s.charCodeAt(i);
    v = Math.imul(v, 16777619);
  }
  return v >>> 0;
}
