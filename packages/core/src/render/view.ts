import { AS_CHOSEN, type Palette } from '../color';
import { visibleWorld } from '../input/viewport';
import type { Document, Element, Sheet } from '../model';
import { type Box, growBox, intersects } from '../model/geometry';
import { type SheetOrigin, sheetOrigins } from '../pages';
import type { Frozen } from '../store';
import { textLayoutGeneration } from '../text/layout';
import { domArea } from './area';
import { arrange, onlyViewport } from './arrange';
import { Desk } from './desk-view';
import { type Detail, detailFor } from './detail';
import { inputsOf, same } from './inputs';
import { LooseLayer } from './loose';
import { markEditing, markFaded, markRead } from './marks';
import { ViewportMotion } from './motion';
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
import { lettersUpright, setUpright } from './upright';

interface Drawn<T> {
  /** What the node was drawn from. Same objects, same drawing: the store never edits in place. */
  inputs: readonly unknown[];
  node: SVGElement;
  data: T;
}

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
  /**
   * What is being drawn (a pen or highlighter stroke before it is let go), under the overlay. Not
   * touched by `update`, so the scene is not redrawn while a stroke grows.
   */
  readonly active: SVGGElement;
  /** Element bounds as of the last `update`, or a later `sync` (hit tests sync it first). */
  readonly index: SpatialIndex = new SpatialIndex();
  readonly #doc: globalThis.Document;
  readonly #svg: SVGSVGElement;
  #ctx: RenderContext;
  // Low while zoomed out (detail.ts): hand-drawn outlines as plain strokes.
  #detail: Detail = 'full';
  readonly #sheetLayer: SVGElement;
  readonly #looseLayer: SVGElement;
  readonly #desk: Desk;
  readonly #sheets = new Map<string, Drawn<{ content: SVGElement }>>();
  // `upright`: natural letters in the node stand upright (low detail, upright.ts).
  readonly #elements = new Map<string, Drawn<{ upright: boolean }>>();
  #drawn: Frozen<Document> | null = null;
  #resized = false;
  #order: SceneOrder = { sheets: [], loose: [] };
  #sheetById = new Map<string, Frozen<Sheet>>();
  #title = '';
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
  #faded = new Set<string>();
  // Reading mode's page: the canvas shows only it (see DESK_STYLE); null when not reading.
  #reading: string | null = null;
  // The loose layer's ink and palette, following the canvas colour or the theme.
  readonly #loose: LooseLayer;
  readonly #motion: ViewportMotion | null;
  // Pans move the painted canvas on the compositor (pan-layer.ts); only with `settled`, which
  // tells when to paint it again for where the view stopped.
  readonly #layer: PanLayer | null;
  #transform = '';

  /**
   * `settled`: called when the view stops panning or zooming, to draw again: a change of detail
   * waits for it (motion.ts). Without it, detail follows the zoom at once.
   */
  constructor(svg: SVGSVGElement, ctx: RenderContext, settled?: () => void) {
    this.#motion = settled ? new ViewportMotion(svg.ownerDocument.defaultView, settled) : null;
    this.#layer = settled ? new PanLayer(svg) : null;
    this.#doc = svg.ownerDocument;
    this.#svg = svg;
    // Lines attached to blocks look their blocks up as drawn now.
    this.#ctx = {
      ...ctx,
      scene: {
        element: (id) => this.#elementById.get(id),
        origin: (parentId) => (parentId === null ? undefined : this.#origins.get(parentId)),
      },
    };
    const layer = (name: string) => h('g', { 'data-layer': name });
    this.world = toDom(
      h('g', { 'data-layer': 'world' }, [
        // The desk's Grid, Lined or Dotted pattern, in world space (desk-lines.ts).
        layer('desk-lines'),
        layer('sheets'),
        layer('loose'),
        // What is being drawn, so the rest is not redrawn every frame.
        layer('active'),
        // Selection outlines, handles and guides.
        layer('overlay'),
      ]),
      this.#doc,
    ) as SVGGElement;
    svg.appendChild(this.world);
    const [deskLines, sheets, loose, active, overlay] = Array.from(
      this.world.childNodes,
    ) as SVGElement[];
    this.#desk = new Desk(svg, deskLines as SVGElement, ctx);
    this.#sheetLayer = sheets as SVGElement;
    this.#looseLayer = loose as SVGElement;
    this.active = active as SVGGElement;
    this.overlay = overlay as SVGGElement;
    // A theme switch can turn a canvas without a colour dark: its loose elements are redrawn.
    this.#loose = new LooseLayer(svg, this.#looseLayer, () => this.#draw(Infinity));
  }

  /** What every id the scene defines starts with (see `RenderContext.idPrefix`). */
  get idPrefix(): string {
    return this.#ctx.idPrefix;
  }

  /** The colours elements outside a sheet are drawn in now. */
  get loosePalette(): Palette {
    return this.#loose.palette;
  }

  /** Shows the elements `ids` faded (ink the eraser will take), and the rest as usual. */
  setFaded(ids: Iterable<string>): void {
    const next = new Set(ids);
    for (const id of this.#faded) {
      if (!next.has(id)) markFaded(this.#elements.get(id)?.node, false);
    }
    for (const id of next) markFaded(this.#elements.get(id)?.node, true);
    this.#faded = next;
  }

  /**
   * Reading mode: shows only sheet `id` (the rest of the scene stays in the DOM, hidden by the
   * stylesheet, so turning a page replaces no node). Null shows everything again.
   */
  setReading(id: string | null): void {
    if (id === this.#reading) return;
    this.#reading = id;
    if (id === null) this.#svg.removeAttribute('data-reading');
    else this.#svg.setAttribute('data-reading', '');
    for (const [sheetId, drawn] of this.#sheets) markRead(drawn.node, sheetId === id);
  }

  /**
   * Shows `viewport`. `moving`: a pan or zoom gesture is under way and nothing else changed, so a
   * pan may move the painted canvas instead of the world group, and the desk stays as drawn.
   */
  setViewport(viewport: Frozen<Document['viewport']>, moving = false): void {
    const shown = this.#layer?.show(viewport, moving) ?? { painted: viewport, repaint: true };
    const { x, y, zoom } = shown.painted;
    const transform = `translate(${num(x)} ${num(y)}) scale(${zoom})`;
    if (transform !== this.#transform) {
      this.#transform = transform;
      this.world.setAttribute('transform', transform);
    }
    this.#desk.setViewport(viewport, !moving ? 'still' : shown.repaint ? 'repainting' : 'moving');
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
    // Detail (hand-drawn outlines, natural letters) changes once the view is still, never under
    // a moving gesture; a new or edited document is drawn at the detail of its zoom at once.
    const edited = !last || !onlyViewport(last, doc);
    this.#motion?.step(doc.viewport);
    const detail =
      this.#motion?.moving && !edited ? this.#detail : detailFor(doc.viewport.zoom, this.#detail);
    const detailChanged = detail !== this.#detail;
    if (detailChanged) {
      this.#detail = detail;
      this.#ctx = { ...this.#ctx, detail };
    }
    if (edited) {
      this.#sync(doc);
      this.#area = domArea(doc.viewport, this.#size, null);
      this.#draw(Infinity);
    } else {
      const area = domArea(doc.viewport, this.#size, resized ? null : this.#area);
      // Crossing the detail line redraws hand-drawn outlines on screen now, the rest as they come.
      if (area !== this.#area || detailChanged) {
        this.#area = area;
        this.#draw(FILL_PER_FRAME);
      }
    }
    this.setViewport(doc.viewport, !!this.#motion?.moving && !edited && !resized);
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

  /** A picture's file loaded (or failed to): the next `update` redraws the pictures it changed. */
  imagesChanged(): void {
    this.#drawn = null;
  }

  /** Text was measured again (fonts loaded): the next `update` re-indexes and redraws text. */
  remeasure(): void {
    this.index.reset();
    this.#drawn = null;
  }

  destroy(): void {
    this.#motion?.destroy();
    this.#loose.destroy();
    this.#desk.destroy();
    this.#layer?.destroy();
    this.world.remove();
    this.#sheets.clear();
    this.#elements.clear();
    this.#drawn = null;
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
    this.#title = doc.title;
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
    const ring = this.index.search(growBox(screen, screen.width / 4, screen.height / 4));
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
    // A cover shows the document's title, measured in the cover's font.
    const inputs: unknown[] = [sheet, at.x, at.y];
    if (sheet.paper.template === 'cover') inputs.push(this.#title, textLayoutGeneration());
    const drawn = this.#sheets.get(sheet.id);
    if (drawn && same(drawn.inputs, inputs)) return drawn;
    const node = toDom(renderSheet(sheet, this.#ctx, at, this.#title), this.#doc);
    markRead(node, sheet.id === this.#reading);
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
    const inputs = inputsOf(el, sheet, palette, elements, this.#detail, this.#ctx.images);
    const upright = lettersUpright(el, this.#detail);
    const drawn = this.#elements.get(el.id);
    if (drawn && same(drawn.inputs, inputs)) {
      // Crossing the detail line turns natural letters in the same nodes (upright.ts).
      if (drawn.data.upright !== upright) {
        setUpright(drawn.node, upright);
        drawn.data.upright = upright;
      }
      return drawn.node;
    }
    const node = toDom(renderElement(el, this.#ctx, palette), this.#doc);
    if (el.id === this.#editing) markEditing(node, this.#editingPart);
    if (this.#faded.has(el.id)) markFaded(node, true);
    drawn?.node.replaceWith(node);
    this.#elements.set(el.id, { inputs, node, data: { upright } });
    return node;
  }
}
