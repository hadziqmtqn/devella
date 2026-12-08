// A to-do list as SVG, from `todoLayout`: a rounded card in its colour, the title, a progress bar
// with "done/total", each item with a round or square checkbox (checked ones green and their text
// faded), and in the editor a "+ Add task" row. Follows the prototype's `todoSvg`; no DOM. Card and
// text colours go through the palette of what the list sits on (a dark tone on a dark canvas).

import { AS_CHOSEN, type Palette } from '../color';
import { createTranslator, type Translate } from '../i18n';
import { centerOf, rotationOf } from '../model/geometry';
import type { TodoElement } from '../model/types';
import { naturalLine } from '../render/natural-line';
import type { RenderContext } from '../render/scene';
import { h, num, type SvgNode } from '../render/svg';
import { inkOn } from '../render/text';
import { naturalOf } from '../render/upright';
import type { Frozen } from '../store/freeze';
import { type LayoutStyle, layoutText, type TextLayout } from '../text/layout';
import { fontFamily } from '../text/measure';
import { checkSeed, renderCheck } from './checks';
import { CHECK_COLOR, type TodoLayout, todoLayout } from './layout';

/**
 * The colour of a to-do's text as `palette` shows it: its own, or for `auto`, dark on a light card
 * and light on a dark one (the card as drawn: a dark tone of it on a dark canvas).
 */
export function todoInk(el: Frozen<TodoElement>, palette: Palette = AS_CHOSEN): string {
  return el.style.color === 'auto' ? inkOn(palette.fill(el.color)) : palette.ink(el.style.color);
}

/**
 * The `data-part` of a line's drawn text, the title or item `index`: what the editor hides while
 * it is typed in.
 */
export const todoPart = (line: 'title' | number): string =>
  line === 'title' ? 'title' : `item:${line}`;

// Numbers in a drawing made without the editor's translator (an export) are formatted in English.
let englishTranslator: Translate | null = null;
function english(): Translate {
  englishTranslator ??= createTranslator();
  return englishTranslator;
}

/**
 * A to-do list card in `palette`. `ctx.interactive` adds the "+ Add task" row, which only the
 * editor draws.
 */
export function renderTodo(
  el: Frozen<TodoElement>,
  ctx: RenderContext,
  palette: Palette = AS_CHOSEN,
): SvgNode {
  const L = todoLayout(el);
  const t = ctx.t ?? english();
  const ink = todoInk(el, palette);
  const family = fontFamily(el.style.font);
  const { x, y } = el;
  const left = x + L.pad;

  const natural = naturalOf(el, ctx.detail);
  // `part`: the title or an item, written naturally when the list is; the add row never is.
  const text = (
    layout: TextLayout,
    style: LayoutStyle,
    at: number,
    top: number,
    attrs = {},
    part?: string,
  ) => {
    const node = h(
      'text',
      {
        'font-family': family,
        'font-size': style.fontSize,
        fill: ink,
        style: 'white-space:pre',
        ...attrs,
      },
      layout.lines.map((line, i) =>
        h(
          'tspan',
          {
            x: at,
            y: top + layout.baseline + i * layout.lineHeight,
            ...naturalLine(
              natural && part ? { ...natural, seed: `${natural.seed}:${part}` } : undefined,
              i,
              line.text,
              style.fontSize,
            ),
          },
          [line.text],
        ),
      ),
    );
    const marker = part ? el.style.highlight : null;
    return marker ? h('g', {}, [...highlightBands(layout, style, at, top, marker), node]) : node;
  };

  const box = { x, y, width: el.width, height: L.height };
  const nodes: SvgNode[] = [
    h('rect', {
      'data-todo-card': '',
      ...box,
      rx: 14,
      fill: palette.fill(el.color),
      stroke: 'rgba(43, 40, 64, 0.1)',
      'stroke-width': 1,
    }),
    text(
      L.title,
      L.titleStyle,
      left,
      y + L.titleTop,
      { 'data-todo-title': '', 'data-part': todoPart('title') },
      todoPart('title'),
    ),
    progress(
      L,
      left,
      y + L.barTop,
      ink,
      family,
      t('todo.progress', { done: L.done, total: L.total }),
    ),
  ];

  const checks = {
    round: (el.checkStyle ?? 'bullet') === 'bullet',
    ink,
    stroke: Math.max(1.2, el.style.fontSize / 15),
    seed: checkSeed(el.id),
  };
  L.items.forEach((item, i) => {
    nodes.push(
      renderCheck(item, x, y, i, checks),
      text(
        item.text,
        L.itemStyle,
        left + L.indent,
        y + item.top,
        {
          'data-todo-item': i,
          'data-part': todoPart(i),
          'data-done': item.done ? '' : undefined,
          'fill-opacity': item.done ? 0.5 : undefined,
        },
        todoPart(i),
      ),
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

// The whole list's text highlight (the panel's Text highlight): a band behind each line's words,
// as rich text draws its highlighted words.
function highlightBands(
  layout: TextLayout,
  style: LayoutStyle,
  left: number,
  top: number,
  color: string,
): SvgNode[] {
  const size = style.fontSize;
  return layout.lines
    .map((line, i) => ({ line, base: top + layout.baseline + i * layout.lineHeight }))
    .filter(({ line }) => line.width > 0 && line.text.trim() !== '')
    .map(({ line, base }) =>
      h('rect', {
        'data-highlight': '',
        x: left - 2,
        y: base - size * 0.72,
        width: line.width + 4,
        height: size * 0.84,
        rx: size * 0.16,
        fill: color,
        'fill-opacity': 0.9,
      }),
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
