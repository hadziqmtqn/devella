import { AS_CHOSEN, type Palette } from '../color';
import { visibleWorld } from '../input/viewport';
import type { Document, Element, Sheet } from '../model';
import { type Box, elementBoxes } from '../model/geometry';
import { type SheetOrigin, sheetOrigins } from '../pages';
import type { Frozen } from '../store';
import { textLayoutGeneration } from '../text/layout';
import { Desk } from './desk';
import { LooseLayer } from './loose';
import { markEditing } from './marks';
import { PanLayer } from './pan-layer';
import {
  type RenderContext,
  renderElement,
  renderSheet,
  type SceneOrder,
  sceneOrder,
} from './scene';
import { SpatialIndex } from './spatial';
import { h, num, toDom } from './svg';

interface Drawn<T> {
  /** What the node was drawn from. Same objects, same drawing: the store never edits in place. */
  inputs: readonly unknown[];
  node: SVGElement;
  data: T;
}

// Everything an element's drawing depends on: itself, its sheet, its palette (for loose elements
// it follows the canvas's tone, so a dark canvas redraws them but not what is on sheets), blocks
// its ends attach to, and for blocks whose box is measured (text, notes, to-do lists, tables), the
// fonts they were measured with.
function inputsOf(
  el: Frozen<Element>,
  sheet: Frozen<Sheet> | undefined,
  palette: Palette,
  elements: Map<string, Frozen<Element>>,
): unknown[] {
  const inputs: unknown[] = [el, sheet, palette];
  if (elementBoxes[el.type]) inputs.push(textLayoutGeneration());
  if (el.type === 'shape') {
    if (el.label) inputs.push(textLayoutGeneration());
    if (el.startBinding) inputs.push(elements.get(el.startBinding.elementId));
    if (el.endBinding) inputs.push(elements.get(el.endBinding.elementId));
  }
  return inputs;
}

const same = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

// Makes `nodes`, in this order, the children of `container`, moving only nodes that are out of
// place. Children not in `nodes` (deleted, or culled) are taken out first: left in, the ones
// before the kept nodes (a strip that scrolled away) would make every kept node look out of place
// and move.
function arrange(container: SVGElement, nodes: readonly SVGElement[]): void {
  const keep = new Set<Node>(nodes);
  let child = container.firstChild;
  while (child) {
    const next = child.nextSibling;
    if (!keep.has(child)) container.removeChild(child);
    child = next;
  }
  let cursor = container.firstChild;
  for (const node of nodes) {
    if (node === cursor) cursor = cursor.nextSibling;
    else container.insertBefore(node, cursor);
  }
}

// True when `b` differs from `a` in nothing but the viewport (a pan or zoom).
function onlyViewport(a: Frozen<Document>, b: Frozen<Document>): boolean {
  for (const key of Object.keys(b) as (keyof Document)[]) {
    if (key !== 'viewport' && a[key] !== b[key]) return false;
  }
  return true;
}

const intersects = (a: Box, b: Box) =>
  a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

const covers = (outer: Box, inner: Box) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

const grow = (box: Box, dx: number, dy: number): Box => ({
  x: box.x - dx,
  y: box.y - dy,
  width: box.width + 2 * dx,
  height: box.height + 2 * dy,
});

/**
 * How many off-screen elements a pan step puts into the DOM per frame. A step at 40% zoom brings
 * in ~120 elements, ~13 nodes each with wrapped labels; in one frame the browser's style and text
 * layout for them took two frames on the CI runners. They are off screen when the step happens
 * (it happens while a quarter screen of margin is left), so a few frames of filling is invisible.
 */
const FILL_PER_FRAME = 40;

/**
 * Keeps an `<svg>` in step with the document. `update` rebuilds only what changed; pan and zoom
 * set one transform on the world group.
 *
 * Once `setSize` gives it the canvas size, only sheets and elements near the screen are in the
 * DOM (viewport culling). Nodes for the rest are kept, detached, and put back while their inputs
 * are unchanged.
 */
export class SceneView {
  readonly world: SVGGElement;
  /** Above everything: selection outlines, handles and guides. Not touched by `update`. */
  readonly overlay: SVGGElement;
  /** Element bounds as of the last `update`, or a later `sync` (hit tests sync it first). */
  readonly index: SpatialIndex = new SpatialIndex();
  readonly #doc: globalThis.Document;
  readonly #ctx: RenderContext;
  readonly #sheetLayer: SVGElement;
  readonly #looseLayer: SVGElement;
  readonly #desk: Desk;
  readonly #sheets = new Map<string, Drawn<{ content: SVGElement }>>();
  readonly #elements = new Map<string, Drawn<null>>();
  #drawn: Frozen<Document> | null = null;
  #resized = false;
  #order: SceneOrder = { sheets: [], loose: [] };
  #sheetById = new Map<string, Frozen<Sheet>>();
  #elementById = new Map<string, Frozen<Element>>();
  #size: { width: number; height: number } | null = null;
  // The world area the DOM holds, larger than the screen so a short pan needs no DOM work.
  // Null: everything (the size is not known).
  #area: Box | null = null;
  // Element ids allowed in the DOM while a pan step is still filling the area; null: all of it.
  #allowed: Set<string> | null = null;
  #filling = false;
  #origins: ReadonlyMap<string, SheetOrigin> = new Map();
  #editing: string | null = null;
  #editingPart: string | null = null;
  // The loose layer's ink and palette, following the canvas colour or the theme.
  readonly #loose: LooseLayer;
  // DIAGNOSTIC (#65 prototype): the compositor layer, on when `globalThis.__devellaPan` is true.
  readonly #layer: PanLayer | null;
  #painted = '';

  constructor(svg: SVGSVGElement, ctx: RenderContext, settled: () => void = () => {}) {
    this.#doc = svg.ownerDocument;
    this.#ctx = ctx;
    const layer = (name: string) => h('g', { 'data-layer': name });
    this.world = toDom(
      h('g', { 'data-layer': 'world' }, [
        layer('sheets'),
        layer('loose'),
        // What is being drawn or typed, so the rest is not redrawn every frame (later issues).
        layer('active'),
        // Selection outlines, handles and guides.
        layer('overlay'),
      ]),
      this.#doc,
    ) as SVGGElement;
    const mode = (globalThis as { __devellaPan?: string }).__devellaPan;
    this.#layer =
      mode === 'layer' || mode === 'pin' || mode === 'box' || mode === 'dir' || mode === 'lane'
        ? new PanLayer(svg, settled, mode)
        : null;
    (this.#layer?.node ?? svg).appendChild(this.world);
    this.#desk = new Desk(svg, ctx);
    const [sheets, loose, , overlay] = Array.from(this.world.childNodes) as SVGElement[];
    this.#sheetLayer = sheets as SVGElement;
    this.#looseLayer = loose as SVGElement;
    this.overlay = overlay as SVGGElement;
    // A theme switch can turn a canvas without a colour dark: its loose elements are redrawn.
    this.#loose = new LooseLayer(svg, this.#looseLayer, () => this.#draw(Infinity));
  }

  setViewport(viewport: Frozen<Document['viewport']>): void {
    const shown =
      this.#layer && this.#size ? this.#layer.show(viewport) : { painted: viewport, dx: 0, dy: 0 };
    const { x, y, zoom } = shown.painted;
    const transform = `translate(${num(x + shown.dx)} ${num(y + shown.dy)}) scale(${zoom})`;
    if (transform !== this.#painted) {
      this.#painted = transform;
      this.world.setAttribute('transform', transform);
    }
    this.#desk.setViewport(viewport);
  }

  /** The canvas size in CSS px; the next `update` uses it. Null turns culling off. */
  setSize(size: { width: number; height: number } | null): void {
    this.#size = size && { width: Math.max(0, size.width), height: Math.max(0, size.height) };
    this.#desk.setSize(this.#size);
    this.#layer?.setSize(this.#size);
    this.#resized = true;
  }

  update(doc: Frozen<Document>): void {
    const last = this.#drawn;
    const resized = this.#resized;
    this.#drawn = doc;
    this.#resized = false;
    if (!last || !onlyViewport(last, doc)) {
      this.#sync(doc);
      this.#area = this.#areaFor(doc.viewport, null);
      this.#draw(Infinity);
    } else {
      const area = this.#areaFor(doc.viewport, resized ? null : this.#area);
      if (area !== this.#area) {
        this.#area = area;
        this.#draw(FILL_PER_FRAME);
      }
    }
    this.setViewport(doc.viewport);
  }

  /**
   * True while a pan step has off-screen elements still to put into the DOM: call `fill` on the
   * next frames until it is false.
   */
  get filling(): boolean {
    return this.#filling;
  }

  /** Puts the next few off-screen elements of a pan step into the DOM. */
  fill(): void {
    if (this.#filling) this.#draw(FILL_PER_FRAME);
  }

  /**
   * The block being typed in: its own text is hidden (the editor's textarea shows it), its card
   * or background stays. Null when nothing is. With `part` (a table cell), only the node marked
   * `data-part="<part>"` is hidden.
   */
  setEditing(id: string | null, part: string | null = null): void {
    // '' marks the whole text.
    const mark = id === null ? null : (part ?? '');
    if (id === this.#editing && mark === this.#editingPart) return;
    const before = this.#editing === null ? undefined : this.#elements.get(this.#editing);
    if (before) markEditing(before.node, null);
    this.#editing = id;
    this.#editingPart = mark;
    const now = id === null ? undefined : this.#elements.get(id);
    if (now) markEditing(now.node, this.#editingPart);
  }

  /** Text was measured again (fonts loaded): the next `update` re-indexes and redraws text. */
  remeasure(): void {
    this.index.reset();
    this.#drawn = null;
  }

  destroy(): void {
    this.#loose.destroy();
    this.#desk.destroy();
    this.world.remove();
    this.#layer?.destroy();
    this.#sheets.clear();
    this.#elements.clear();
    this.#drawn = null;
  }

  // What part of the world to keep in the DOM: the screen plus half a screen each side. It is
  // kept while a quarter screen of it is left on every side and it is not much larger than the
  // screen (after zooming in). Moving it in quarter-screen steps keeps each step's new nodes few.
  #areaFor(viewport: Frozen<Document['viewport']>, current: Box | null): Box | null {
    if (!this.#size) return null;
    const screen = visibleWorld(viewport, this.#size.width, this.#size.height);
    if (current && current.width <= screen.width * 3) {
      const [dx, dy] = [screen.width / 4, screen.height / 4];
      const inner = {
        x: current.x + dx,
        y: current.y + dy,
        width: current.width - 2 * dx,
        height: current.height - 2 * dy,
      };
      if (covers(inner, screen)) return current;
    }
    return {
      x: screen.x - screen.width / 2,
      y: screen.y - screen.height / 2,
      width: screen.width * 2,
      height: screen.height * 2,
    };
  }

  // The document's content changed: forget what was deleted, re-sort and re-index.
  #sync(doc: Frozen<Document>): void {
    const sheets = new Map(doc.sheets.map((s) => [s.id, s]));
    const elements = new Map(doc.elements.map((el) => [el.id, el]));

    for (const [id, drawn] of this.#elements) {
      if (!elements.has(id)) {
        drawn.node.remove();
        this.#elements.delete(id);
      }
    }
    for (const [id, drawn] of this.#sheets) {
      if (!sheets.has(id)) {
        drawn.node.remove();
        this.#sheets.delete(id);
      }
    }

    this.#sheetById = sheets;
    this.#elementById = elements;
    this.#order = sceneOrder(doc);
    this.#origins = sheetOrigins(doc);
    this.index.sync(doc.elements, this.#origins);
    this.#desk.setCanvas(doc.canvas);
    this.#loose.setCanvas(doc.canvas);
  }

  // Puts what is in the area into the DOM, in drawing order, and takes the rest out. A sheet
  // stays whole (paper, clip path, template pattern) while any part of it is in the area.
  // `budget`: how many elements that are in the area but off screen may come in now; elements on
  // screen always do. The rest wait for `fill`.
  #draw(budget: number): void {
    const area = this.#area;
    const near = area && this.index.search(area);
    const allowed = near && this.#allow(near, budget);
    const sheets = this.#sheetById;
    const elements = this.#elementById;
    const shown = (list: Frozen<Element>[]) =>
      (allowed ? list.filter((el) => allowed.has(el.id)) : list).map((el) =>
        this.#drawElement(el, sheets, elements),
      );

    const sheetNodes: SVGElement[] = [];
    for (const { sheet, elements: onSheet } of this.#order.sheets) {
      const at = this.#origins.get(sheet.id) ?? sheet;
      if (area && !intersects(area, { ...at, width: sheet.width, height: sheet.height })) continue;
      const drawn = this.#drawSheet(sheet, at);
      arrange(drawn.data.content, shown(onSheet));
      sheetNodes.push(drawn.node);
    }
    arrange(this.#sheetLayer, sheetNodes);
    arrange(this.#looseLayer, shown(this.#order.loose));
  }

  // Which of `near` go into the DOM now: those already there, those on screen, and up to `budget`
  // more, nearest the screen first.
  #allow(near: Set<string>, budget: number): Set<string> {
    const viewport = this.#drawn?.viewport;
    if (budget === Infinity || !viewport || !this.#size) {
      this.#allowed = null;
      this.#filling = false;
      return near;
    }
    const screen = visibleWorld(viewport, this.#size.width, this.#size.height);
    const allowed = new Set<string>();
    for (const id of this.#allowed ?? []) if (near.has(id)) allowed.add(id);
    for (const id of this.index.search(screen)) if (near.has(id)) allowed.add(id);
    let left = budget;
    const ring = this.index.search(grow(screen, screen.width / 4, screen.height / 4));
    for (const ids of [ring, near]) {
      for (const id of ids) {
        if (left === 0) break;
        if (near.has(id) && !allowed.has(id)) {
          allowed.add(id);
          left -= 1;
        }
      }
    }
    this.#filling = allowed.size < near.size;
    this.#allowed = this.#filling ? allowed : null;
    return allowed;
  }

  #drawSheet(sheet: Frozen<Sheet>, at: SheetOrigin): Drawn<{ content: SVGElement }> {
    const inputs = [sheet, at.x, at.y];
    const drawn = this.#sheets.get(sheet.id);
    if (drawn && same(drawn.inputs, inputs)) return drawn;
    const node = toDom(renderSheet(sheet, this.#ctx, at), this.#doc);
    const next = { inputs, node, data: { content: node.lastChild as SVGElement } };
    // Elements on the old paper are drawn again (their sheet changed) and land in the new one.
    drawn?.node.replaceWith(node);
    this.#sheets.set(sheet.id, next);
    return next;
  }

  #drawElement(
    el: Frozen<Element>,
    sheets: Map<string, Frozen<Sheet>>,
    elements: Map<string, Frozen<Element>>,
  ): SVGElement {
    const sheet = el.parentId === null ? undefined : sheets.get(el.parentId);
    // On paper every colour shows as chosen; an element whose sheet is gone is drawn loose.
    const palette = sheet ? AS_CHOSEN : this.#loose.palette;
    const inputs = inputsOf(el, sheet, palette, elements);
    const drawn = this.#elements.get(el.id);
    if (drawn && same(drawn.inputs, inputs)) return drawn.node;
    const node = toDom(renderElement(el, this.#ctx, palette), this.#doc);
    if (el.id === this.#editing) markEditing(node, this.#editingPart);
    drawn?.node.replaceWith(node);
    this.#elements.set(el.id, { inputs, node, data: null });
    return node;
  }
}
