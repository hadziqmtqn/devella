import { visibleWorld } from '../input/viewport';
import type { Document, Element, Sheet } from '../model';
import type { Box } from '../model/geometry';
import { type SheetOrigin, sheetOrigins } from '../pages';
import type { Frozen } from '../store';
import { textLayoutGeneration } from '../text/layout';
import { Desk } from './desk';
import {
  canvasInk,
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

// Everything an element's drawing depends on: itself, its sheet, blocks its ends attach to, and
// for text, the fonts it was measured with.
function inputsOf(
  el: Frozen<Element>,
  sheets: Map<string, Frozen<Sheet>>,
  elements: Map<string, Frozen<Element>>,
): unknown[] {
  const inputs: unknown[] = [el, el.parentId === null ? null : sheets.get(el.parentId)];
  if (el.type === 'text' || el.type === 'note' || el.type === 'table') {
    inputs.push(textLayoutGeneration());
  }
  if (el.type === 'shape') {
    if (el.startBinding) inputs.push(elements.get(el.startBinding.elementId));
    if (el.endBinding) inputs.push(elements.get(el.endBinding.elementId));
  }
  return inputs;
}

// Marks an element's node as being typed in (`part`: '' for all its text, or one part's id), or
// clears the mark (null). A part is hidden with `visibility`; the stylesheet hides whole text.
function markEditing(node: SVGElement, part: string | null): void {
  for (const hidden of partsOf(node, (el) => el.getAttribute('data-editing-part') !== null)) {
    hidden.removeAttribute('data-editing-part');
    hidden.removeAttribute('visibility');
  }
  if (part === null) {
    node.removeAttribute('data-editing');
    return;
  }
  node.setAttribute('data-editing', part);
  if (part === '') return;
  for (const target of partsOf(node, (el) => el.getAttribute('data-part') === part)) {
    target.setAttribute('data-editing-part', '');
    target.setAttribute('visibility', 'hidden');
  }
}

// The descendants of `node` that `test` picks (no selector engine, so it runs on any DOM).
function partsOf(
  node: globalThis.Element,
  test: (el: globalThis.Element) => boolean,
): globalThis.Element[] {
  const found: globalThis.Element[] = [];
  const walk = (el: globalThis.Element) => {
    for (const child of Array.from(el.children ?? [])) {
      if (test(child)) found.push(child);
      walk(child);
    }
  };
  walk(node);
  return found;
}

const same = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

// Makes `nodes`, in this order, the children of `container`, moving only nodes that are out of
// place. Children not in `nodes` (deleted, or culled) are taken out.
function arrange(container: SVGElement, nodes: readonly SVGElement[]): void {
  let cursor = container.firstChild;
  for (const node of nodes) {
    if (node === cursor) cursor = cursor.nextSibling;
    else container.insertBefore(node, cursor);
  }
  while (cursor) {
    const next = cursor.nextSibling;
    container.removeChild(cursor);
    cursor = next;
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
  #origins: ReadonlyMap<string, SheetOrigin> = new Map();
  #editing: string | null = null;
  #editingPart: string | null = null;
  #looseInk: string | undefined;

  constructor(svg: SVGSVGElement, ctx: RenderContext) {
    this.#doc = svg.ownerDocument;
    this.#ctx = ctx;
    this.#desk = new Desk(svg, ctx);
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
    svg.appendChild(this.world);
    const [sheets, loose, , overlay] = Array.from(this.world.childNodes) as SVGElement[];
    this.#sheetLayer = sheets as SVGElement;
    this.#looseLayer = loose as SVGElement;
    this.overlay = overlay as SVGGElement;
  }

  setViewport({ x, y, zoom }: Frozen<Document['viewport']>): void {
    this.world.setAttribute('transform', `translate(${num(x)} ${num(y)}) scale(${zoom})`);
    this.#desk.setViewport({ x, y, zoom });
  }

  /** The canvas size in CSS px; the next `update` uses it. Null turns culling off. */
  setSize(size: { width: number; height: number } | null): void {
    this.#size = size && { width: Math.max(0, size.width), height: Math.max(0, size.height) };
    this.#desk.setSize(this.#size);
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
      this.#draw();
    } else {
      const area = this.#areaFor(doc.viewport, resized ? null : this.#area);
      if (area !== this.#area) {
        this.#area = area;
        this.#draw();
      }
    }
    this.setViewport(doc.viewport);
  }

  /**
   * The block being typed in: its own text is hidden (the editor's textarea shows it), its card
   * or background stays. Null when nothing is. With `part` (a table cell), only the node marked
   * `data-part="<part>"` is hidden.
   */
  setEditing(id: string | null, part: string | null = null): void {
    if (id === this.#editing && part === this.#editingPart) return;
    const before = this.#editing === null ? undefined : this.#elements.get(this.#editing);
    if (before) markEditing(before.node, null);
    this.#editing = id;
    this.#editingPart = id === null ? null : part;
    const now = id === null ? undefined : this.#elements.get(id);
    if (now) markEditing(now.node, this.#editingPart);
  }

  /** Text was measured again (fonts loaded): the next `update` re-indexes and redraws text. */
  remeasure(): void {
    this.index.reset();
    this.#drawn = null;
  }

  destroy(): void {
    this.#desk.destroy();
    this.world.remove();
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
    const ink = canvasInk(doc.canvas);
    if (ink !== this.#looseInk) {
      this.#looseInk = ink;
      if (ink === undefined) this.#looseLayer.removeAttribute('style');
      else this.#looseLayer.setAttribute('style', ink);
    }
  }

  // Puts what is in the area into the DOM, in drawing order, and takes the rest out. A sheet
  // stays whole (paper, clip path, template pattern) while any part of it is in the area.
  #draw(): void {
    const area = this.#area;
    const near = area && this.index.search(area);
    const sheets = this.#sheetById;
    const elements = this.#elementById;
    const shown = (list: Frozen<Element>[]) =>
      (near ? list.filter((el) => near.has(el.id)) : list).map((el) =>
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
    const inputs = inputsOf(el, sheets, elements);
    const drawn = this.#elements.get(el.id);
    if (drawn && same(drawn.inputs, inputs)) return drawn.node;
    const node = toDom(renderElement(el, this.#ctx), this.#doc);
    if (el.id === this.#editing) markEditing(node, this.#editingPart);
    drawn?.node.replaceWith(node);
    this.#elements.set(el.id, { inputs, node, data: null });
    return node;
  }
}
