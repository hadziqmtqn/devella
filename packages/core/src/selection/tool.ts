// The select tool: click and box selection, moving, resizing and turning, with alignment guides.
// It plugs into the input layer as a Tool; every drag is one store change run, so one undo step.

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { Element } from '../model';
import {
  type Box,
  centerOf,
  intersects,
  isLine,
  localBox,
  type Point,
  rotationOf,
  unionBox,
  worldBox,
} from '../model/geometry';
import { sheetOrigins } from '../pages';
import type { SpatialIndex } from '../render/spatial';
import type { DocumentStore, Frozen } from '../store';
import { detachMovedLines, reparent, withGroups } from './commands';
import { elementsById, elementsInBox, hitTest, originOf } from './hit';
import type { ToolOverlay } from './overlay';
import type { Selection } from './selection';
import { type Alignment, bestAlign, guidesFor, SNAP_PX, type SnapTarget, snapBox } from './snap';
import { applyResize, cursorFor, type Handle, handleAt, rotateTo } from './transform';

/** Screen px a press must travel before it counts as a drag. */
const DRAG_PX = 3;
/** Screen px around the pointer that still hits an element. */
const HIT_PX = 6;
/** Screen px around the screen that snapping looks at, as the prototype. */
const SNAP_AREA_PX = 200;

/** What the select tool needs from the editor. */
export interface SelectHost {
  readonly store: DocumentStore;
  readonly selection: Selection;
  /** The spatial index, in step with the current document. */
  index(): SpatialIndex;
  /** The part of the world on screen, or null when the canvas size is not known. */
  visibleWorld(): Box | null;
  /** Shows what the tool is doing in the overlay. */
  show(state: ToolOverlay): void;
  /** A double-click on `element`, or on empty paper or canvas (null). */
  doubleClick?(pointer: PointerInfo, element: Frozen<Element> | null): void;
  /**
   * A press a block takes before the selection does (a selected table's column border), or null
   * to leave it to the select tool. Handles come first.
   */
  press?(pointer: PointerInfo): Gesture | null;
  /** The cursor over a spot `press` would take, or null. */
  pressCursor?(pointer: PointerInfo): string | null;
  /**
   * A part of `element` under the pointer that acts on a press (a to-do's checkbox), instead of
   * selecting: the cursor over it and what a press does. Null when there is none.
   */
  action?(pointer: PointerInfo, element: Frozen<Element>): { cursor: string; run(): void } | null;
}

let gestures = 0;

export class SelectTool implements Tool {
  readonly id = 'select';
  readonly #host: SelectHost;
  #cursor = '';

  constructor(host: SelectHost) {
    this.#host = host;
  }

  get cursor(): string {
    return this.#cursor;
  }

  deactivate(): void {
    this.#cursor = '';
    this.#host.show({});
  }

  hover(pointer: PointerInfo): void {
    const doc = this.#host.store.document;
    const zoom = doc.viewport.zoom;
    const grabbed = this.#handleUnder(pointer.world);
    if (grabbed) {
      this.#cursor = cursorFor(grabbed.handle, rotationOf(grabbed.element));
      return;
    }
    const taken = this.#host.pressCursor?.(pointer);
    if (taken) {
      this.#cursor = taken;
      return;
    }
    const el = hitTest(doc, this.#host.index(), pointer.world, HIT_PX / zoom);
    const action = el && this.#host.action?.(pointer, el);
    this.#cursor = action ? action.cursor : el && !el.locked ? 'move' : '';
  }

  doubleClick(pointer: PointerInfo): void {
    const host = this.#host;
    if (!host.doubleClick || this.#handleUnder(pointer.world)) return;
    const doc = host.store.document;
    const el = hitTest(doc, host.index(), pointer.world, HIT_PX / doc.viewport.zoom);
    // Two quick clicks on a checkbox tick it twice; they don't also start typing.
    if (el && host.action?.(pointer, el)) return;
    host.doubleClick(pointer, el);
  }

  down(pointer: PointerInfo): Gesture | null {
    const host = this.#host;
    const doc = host.store.document;
    const zoom = doc.viewport.zoom;

    const grabbed = this.#handleUnder(pointer.world);
    if (grabbed) {
      return grabbed.handle === 'rotate'
        ? this.#rotate(grabbed.element, pointer)
        : this.#resize(grabbed.element, grabbed.handle, pointer);
    }
    const taken = host.press?.(pointer);
    if (taken) return taken;

    const el = hitTest(doc, host.index(), pointer.world, HIT_PX / zoom);
    if (!el) return this.#marquee(pointer);
    const action = pointer.shift ? null : host.action?.(pointer, el);
    if (action) {
      action.run();
      return idle();
    }

    // A press selects the element and its group; Shift adds them, or takes them out again. A
    // press on something already selected keeps the selection, so all of it can be dragged.
    const members = withGroups(doc.elements, [el.id]);
    const selected = host.selection.ids;
    if (pointer.shift) {
      const all = members.every((id) => selected.includes(id));
      host.selection.set(
        all ? selected.filter((id) => !members.includes(id)) : [...selected, ...members],
        doc,
      );
    } else if (!host.selection.has(el.id)) {
      host.selection.set(members, doc);
    }
    if (!host.selection.has(el.id)) return idle();
    return this.#move(pointer);
  }

  // The single selected element's handle under `at`, if any.
  #handleUnder(at: Point): { element: Frozen<Element>; handle: Handle } | null {
    const { store, selection } = this.#host;
    if (selection.size !== 1) return null;
    const doc = store.document;
    const element = elementsById(doc).get(selection.ids[0] as string);
    if (!element) return null;
    const handle = handleAt(element, originOf(doc, element), doc.viewport.zoom, at);
    return handle ? { element, handle } : null;
  }

  // Blocks and sheets on and near the screen to line up with, without `exclude`.
  #snapTargets(exclude: ReadonlySet<string>): SnapTarget[] {
    const host = this.#host;
    const doc = host.store.document;
    const zoom = doc.viewport.zoom;
    const screen = host.visibleWorld();
    const pad = SNAP_AREA_PX / zoom;
    const area = screen && {
      x: screen.x - pad,
      y: screen.y - pad,
      width: screen.width + 2 * pad,
      height: screen.height + 2 * pad,
    };
    const targets: SnapTarget[] = [];
    const origins = sheetOrigins(doc);
    for (const sheet of doc.sheets) {
      const at = origins.get(sheet.id) ?? sheet;
      const box = { x: at.x, y: at.y, width: sheet.width, height: sheet.height, sheet: true };
      if (!area || intersects(box, area)) targets.push(box);
    }
    const near = area ? host.index().search(area) : null;
    for (const el of doc.elements) {
      if (exclude.has(el.id) || (near && !near.has(el.id))) continue;
      // Ink, highlights, tape and lines have no edges worth lining up with.
      if (el.type === 'stroke' || el.type === 'highlight' || el.type === 'tape' || isLine(el)) {
        continue;
      }
      targets.push(worldBox(el, originOf(doc, el)));
    }
    return targets;
  }

  #move(start: PointerInfo): Gesture {
    const { store, selection } = this.#host;
    const doc = store.document;
    const byId = elementsById(doc);
    const elements = selection.ids
      .map((id) => byId.get(id))
      .filter((el): el is Frozen<Element> => el !== undefined && !el.locked);
    if (elements.length === 0) return idle(); // locked blocks can be selected, not moved
    const ids = new Set(elements.map((el) => el.id));
    const startBox = unionBox(elements.map((el) => worldBox(el, originOf(doc, el)))) as Box;
    const key = `select-move-${++gestures}`;
    let targets: SnapTarget[] | null = null;
    let changed = false;

    const apply = (dx: number, dy: number) => {
      const first = !changed;
      changed =
        store.change(
          (draft) => {
            if (first) detachMovedLines(draft, ids);
            for (const el of elements) {
              draft.updateElement(el.id, (edit) => {
                edit.x = el.x + dx;
                edit.y = el.y + dy;
              });
            }
          },
          { origin: 'user', key },
        ) || changed;
    };

    return {
      cursor: 'move',
      move: (p) => {
        if (!targets && !dragged(start, p)) return;
        targets ??= this.#snapTargets(ids);
        let dx = p.world.x - start.world.x;
        let dy = p.world.y - start.world.y;
        let guides: ToolOverlay['guides'];
        if (!p.alt) {
          const zoom = store.document.viewport.zoom;
          const box = { ...startBox, x: startBox.x + dx, y: startBox.y + dy };
          const snap = snapBox(box, targets, SNAP_PX / zoom);
          if (snap.x) dx += snap.x.d;
          if (snap.y) dy += snap.y.d;
          const moved = { ...startBox, x: startBox.x + dx, y: startBox.y + dy };
          guides = guidesFor(moved, targets, [snap.x, snap.y], 0.5 / zoom);
        }
        apply(dx, dy);
        this.#host.show({ mode: 'move', guides });
      },
      end: () => {
        // Dropped on another sheet (or off one): the blocks move there, in the same undo step.
        if (changed) store.change((draft) => reparent(draft, ids), { origin: 'user', key });
        this.#host.show({});
      },
      cancel: () => {
        this.#undo(key, changed);
        this.#host.show({});
      },
    };
  }

  #resize(element: Frozen<Element>, handle: Handle, start: PointerInfo): Gesture {
    const { store } = this.#host;
    const key = `select-resize-${++gestures}`;
    const rotated = rotationOf(element) !== 0;
    // Snapping is off while a turned block resizes (its edges are not on the axes).
    const targets = rotated ? [] : this.#snapTargets(new Set([element.id]));
    const origin = originOf(store.document, element);
    const ox = origin?.x ?? 0;
    const oy = origin?.y ?? 0;
    let changed = false;

    return {
      cursor: cursorFor(handle, rotationOf(element)),
      move: (p) => {
        const zoom = store.document.viewport.zoom;
        const threshold = SNAP_PX / zoom;
        const found: (Alignment | null)[] = [];
        const snap =
          p.alt || targets.length === 0
            ? undefined
            : (x: number | null, y: number | null) => {
                const ax = x === null ? null : bestAlign([x + ox], targets, 'x', threshold);
                const ay = y === null ? null : bestAlign([y + oy], targets, 'y', threshold);
                found.push(ax, ay);
                return {
                  x: x === null ? null : x + (ax?.d ?? 0),
                  y: y === null ? null : y + (ay?.d ?? 0),
                };
              };
        const dx = p.world.x - start.world.x;
        const dy = p.world.y - start.world.y;
        changed =
          store.change(
            (draft) => {
              draft.updateElement(element.id, (edit) =>
                applyResize(edit, element, handle, dx, dy, { shift: p.shift, snap }),
              );
            },
            { origin: 'user', key },
          ) || changed;
        const now = elementsById(store.document).get(element.id);
        const box = now && worldBox(now, origin);
        const guides =
          box && found.some(Boolean) ? guidesFor(box, targets, found, 0.5 / zoom) : undefined;
        this.#host.show({ mode: 'resize', target: element.id, guides });
      },
      end: () => this.#host.show({}),
      cancel: () => {
        this.#undo(key, changed);
        this.#host.show({});
      },
    };
  }

  #rotate(element: Frozen<Element>, start: PointerInfo): Gesture {
    const { store } = this.#host;
    const key = `select-rotate-${++gestures}`;
    const origin = originOf(store.document, element);
    const c = centerOf(localBox(element));
    const center = { x: c.x + (origin?.x ?? 0), y: c.y + (origin?.y ?? 0) };
    const angle = (p: Point) => Math.atan2(p.y - center.y, p.x - center.x);
    const from = angle(start.world);
    let changed = false;
    this.#host.show({ mode: 'rotate', target: element.id });

    return {
      cursor: 'grabbing',
      move: (p) => {
        const rotation = rotateTo(element.rotation, from, angle(p.world), p.shift);
        changed =
          store.change(
            (draft) => {
              draft.updateElement(element.id, (edit) => {
                edit.rotation = rotation;
              });
            },
            { origin: 'user', key },
          ) || changed;
        this.#host.show({ mode: 'rotate', target: element.id });
      },
      end: () => this.#host.show({}),
      cancel: () => {
        this.#undo(key, changed);
        this.#host.show({});
      },
    };
  }

  #marquee(start: PointerInfo): Gesture {
    const { store, selection } = this.#host;
    const before = selection.ids;
    // Shift keeps what was selected and adds to it.
    const base = start.shift ? before : [];
    if (!start.shift) selection.set([], store.document);
    let active = false;

    return {
      move: (p) => {
        if (!active && !dragged(start, p)) return;
        active = true;
        const box = {
          x: Math.min(start.world.x, p.world.x),
          y: Math.min(start.world.y, p.world.y),
          width: Math.abs(p.world.x - start.world.x),
          height: Math.abs(p.world.y - start.world.y),
        };
        const doc = store.document;
        const inside = elementsInBox(doc, this.#host.index(), box);
        selection.set(withGroups(doc.elements, [...base, ...inside]), doc);
        this.#host.show({ mode: 'marquee', marquee: box });
      },
      end: () => this.#host.show({}),
      cancel: () => {
        selection.set(before, store.document);
        this.#host.show({});
      },
    };
  }

  // Takes back a cancelled drag without leaving an undo step behind. (Should something else have
  // changed the document meanwhile, the drag stays, as if it had ended there.)
  #undo(key: string, changed: boolean): void {
    if (changed) this.#host.store.discard(key, 'user');
  }
}

// A press that does nothing more: a locked block, or Shift taking an element out of the selection.
function idle(): Gesture {
  return { move() {}, end() {}, cancel() {} };
}

function dragged(start: PointerInfo, p: PointerInfo): boolean {
  return Math.hypot(p.screen.x - start.screen.x, p.screen.y - start.screen.y) >= DRAG_PX;
}
