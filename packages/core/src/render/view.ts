import type { Document, Element, Sheet } from '../model';
import type { Frozen } from '../store';
import { type RenderContext, renderElement, renderSheet, sceneOrder } from './scene';
import { h, num, toDom } from './svg';

interface Drawn<T> {
  /** What the node was drawn from. Same objects, same drawing: the store never edits in place. */
  inputs: readonly unknown[];
  node: SVGElement;
  data: T;
}

// Everything an element's drawing depends on: itself, its sheet, and blocks its ends attach to.
function inputsOf(
  el: Frozen<Element>,
  sheets: Map<string, Frozen<Sheet>>,
  elements: Map<string, Frozen<Element>>,
): unknown[] {
  const inputs: unknown[] = [el, el.parentId === null ? null : sheets.get(el.parentId)];
  if (el.type === 'shape') {
    if (el.startBinding) inputs.push(elements.get(el.startBinding.elementId));
    if (el.endBinding) inputs.push(elements.get(el.endBinding.elementId));
  }
  return inputs;
}

const same = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

// Puts `nodes` in `container` in this order, moving only nodes that are out of place.
function arrange(container: SVGElement, nodes: readonly SVGElement[]): void {
  let cursor = container.firstChild;
  for (const node of nodes) {
    if (node === cursor) cursor = cursor.nextSibling;
    else container.insertBefore(node, cursor);
  }
}

/**
 * Keeps an `<svg>` in step with the document. `update` rebuilds only what changed; pan and zoom
 * set one transform on the world group.
 */
export class SceneView {
  readonly world: SVGGElement;
  readonly #doc: globalThis.Document;
  readonly #ctx: RenderContext;
  readonly #sheetLayer: SVGElement;
  readonly #looseLayer: SVGElement;
  readonly #sheets = new Map<string, Drawn<{ content: SVGElement }>>();
  readonly #elements = new Map<string, Drawn<null>>();

  constructor(svg: SVGSVGElement, ctx: RenderContext) {
    this.#doc = svg.ownerDocument;
    this.#ctx = ctx;
    const layer = (name: string) => h('g', { 'data-layer': name });
    this.world = toDom(
      h('g', { 'data-layer': 'world' }, [
        layer('sheets'),
        layer('loose'),
        // What is being drawn or typed, so the rest is not redrawn every frame (later issues).
        layer('active'),
        // Selection boxes, handles and guides (later issues).
        layer('overlay'),
      ]),
      this.#doc,
    ) as SVGGElement;
    svg.appendChild(this.world);
    const [sheets, loose] = Array.from(this.world.childNodes) as SVGElement[];
    this.#sheetLayer = sheets as SVGElement;
    this.#looseLayer = loose as SVGElement;
  }

  setViewport({ x, y, zoom }: Frozen<Document['viewport']>): void {
    this.world.setAttribute('transform', `translate(${num(x)} ${num(y)}) scale(${zoom})`);
  }

  update(doc: Frozen<Document>): void {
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

    const order = sceneOrder(doc);
    const sheetNodes = order.sheets.map(({ sheet, elements: onSheet }) => {
      const drawn = this.#drawSheet(sheet);
      arrange(
        drawn.data.content,
        onSheet.map((el) => this.#drawElement(el, sheets, elements)),
      );
      return drawn.node;
    });
    arrange(this.#sheetLayer, sheetNodes);
    arrange(
      this.#looseLayer,
      order.loose.map((el) => this.#drawElement(el, sheets, elements)),
    );
    this.setViewport(doc.viewport);
  }

  destroy(): void {
    this.world.remove();
    this.#sheets.clear();
    this.#elements.clear();
  }

  #drawSheet(sheet: Frozen<Sheet>): Drawn<{ content: SVGElement }> {
    const drawn = this.#sheets.get(sheet.id);
    if (drawn && drawn.inputs[0] === sheet) return drawn;
    const node = toDom(renderSheet(sheet, this.#ctx), this.#doc);
    const next = { inputs: [sheet], node, data: { content: node.lastChild as SVGElement } };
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
    drawn?.node.replaceWith(node);
    this.#elements.set(el.id, { inputs, node, data: null });
    return node;
  }
}
