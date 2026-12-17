// The select tool: click and box selection and moving, with alignment guides; the handles' resize
// and turn drags are in handles.ts. It plugs into the input layer as a Tool; every drag is one
// store change run, so one undo step.

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { Element } from '../model';
import {
  type Box,
  intersects,
  isLine,
  type Point,
  rotationOf,
  unionBox,
  worldBox,
} from '../model/geometry';
import { sheetOrigins } from '../pages';
import type { SpatialIndex } from '../render/spatial';
import type { DocumentStore, Frozen } from '../store';
import { detachMovedLines, reparent, withGroups } from './commands';
import { groupDrag } from './group-handles';
import { groupCursor, groupHandleAt, insideGroup } from './group-transform';
import { resizeDrag, rotateDrag } from './handles';
import { elementsById, elementsInBox, hitTest, originOf } from './hit';
import type { ToolOverlay } from './overlay';
import type { Selection } from './selection';
import { guidesFor, SNAP_PX, type SnapTarget, snapBox } from './snap';
import { cursorFor, type Handle, handleAt } from './transform';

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
  /** The pointer moving with no button held, or the tool put away (null): a table's grips. */
  hover?(pointer: PointerInfo | null): void;
  /**
   * A press without Shift on `element`, which is now selected (a table makes the cell under the
   * pointer active). A drag that follows moves the selection as usual.
   */
  pressed?(pointer: PointerInfo, element: Frozen<Element>): void;
  /**
   * A drag on `handle` of the one selected `element` that a feature runs itself (a line's ends,
   * which attach to blocks, and its bend), or null to resize as usual. `snapTargets` gives what
   * a dragged point lines up with.
   */
  handleDrag?(
    element: Frozen<Element>,
    handle: Handle,
    pointer: PointerInfo,
    snapTargets: () => SnapTarget[],
  ): Gesture | null;
  /**
   * A part of `element` under the pointer that acts on a press (a to-do's checkbox), instead of
   * selecting: the cursor over it and what a press does. Null when there is none.
   */
  action?(pointer: PointerInfo, element: Frozen<Element>): { cursor: string; run(): void } | null;
  /**
   * A move that a feature lines up itself (text on ruled paper sits on the rules): for
   * `elements` moved by `dx`, `dy` (world px), the `dy` they move by instead, an edit to make to
   * each of them, and what the overlay shows. Null leaves the move to the alignment guides. With
   * Alt (`alt`) nothing snaps, but the feature can still edit what moves.
   */
  moveSnap?(
    elements: readonly Frozen<Element>[],
    dx: number,
    dy: number,
    alt: boolean,
  ): MoveSnap | null;
}

/** A move a feature lines up itself (`SelectHost.moveSnap`). */
export interface MoveSnap {
  /** How far down the elements move instead; absent: the alignment guides decide. */
  dy?: number;
  /** Changes each moved element (a copy being edited) as it lands. */
  edit?(element: Element): void;
  /** Shown in the overlay with the guides. */
  overlay?: Partial<ToolOverlay>;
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
    this.#host.hover?.(null);
  }

  hover(pointer: PointerInfo): void {
    this.#host.hover?.(pointer);
    const doc = this.#host.store.document;
    const zoom = doc.viewport.zoom;
    const group = this.#groupHandle(pointer);
    if (group) {
      this.#cursor = groupCursor(group);
      return;
    }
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
    // A line's bend handle sits on its label: a double-click there types into the label.
    const grabbed = this.#handleUnder(pointer.world);
    if (!host.doubleClick || (grabbed && grabbed.handle !== 'bend')) return;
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

    const group = this.#groupHandle(pointer);
    const scaling = group && groupDrag(host, host.selection.ids, group, pointer);
    if (scaling) return scaling;
    const grabbed = this.#handleUnder(pointer.world);
    if (grabbed) {
      const { element, handle } = grabbed;
      const own = host.handleDrag?.(element, handle, pointer, () =>
        this.#snapTargets(new Set([element.id])),
      );
      if (own) return own;
      return handle === 'rotate'
        ? rotateDrag(host, element, pointer)
        : resizeDrag(host, element, handle, pointer, () =>
            this.#snapTargets(new Set([element.id])),
          );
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
    if (!pointer.shift) host.pressed?.(pointer, el);
    return this.#move(pointer);
  }

  /**
   * For another tool working on the selection (the lasso): a press on the group frame's handles
   * scales or turns the selection, a press inside its box moves it. Null elsewhere.
   */
  grab(pointer: PointerInfo): Gesture | null {
    const group = this.#groupHandle(pointer);
    const { store, selection } = this.#host;
    if (group) return groupDrag(this.#host, selection.ids, group, pointer);
    const doc = store.document;
    if (
      selection.size === 0 ||
      !insideGroup(doc, selection.ids, doc.viewport.zoom, pointer.world)
    ) {
      return null;
    }
    return this.#move(pointer);
  }

  /** The cursor over a spot `grab` would take, or null. */
  grabCursor(pointer: PointerInfo): string | null {
    const group = this.#groupHandle(pointer);
    if (group) return groupCursor(group);
    const { store, selection } = this.#host;
    const doc = store.document;
    return selection.size > 0 && insideGroup(doc, selection.ids, doc.viewport.zoom, pointer.world)
      ? 'move'
      : null;
  }

  // The group frame's handle under the pointer, when several elements are selected.
  #groupHandle(pointer: PointerInfo) {
    const { store, selection } = this.#host;
    if (selection.size < 2) return null;
    const doc = store.document;
    return groupHandleAt(doc, selection.ids, doc.viewport.zoom, pointer.world);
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

    // What each element is moved from: as the drag started, or for a line that let go of its
    // blocks, where it was then drawn.
    let bases = elements;
    const apply = (dx: number, dy: number, edit?: (element: Element) => void) => {
      const first = !changed;
      changed =
        store.change(
          (draft) => {
            if (first) {
              detachMovedLines(draft, ids);
              bases = elements.map((el) => draft.element(el.id) ?? el);
            }
            for (const el of bases) {
              draft.updateElement(el.id, (copy) => {
                copy.x = el.x + dx;
                copy.y = el.y + dy;
                edit?.(copy);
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
        let own: MoveSnap | null = null;
        if (p.alt) {
          own = this.#host.moveSnap?.(elements, dx, dy, true) ?? null;
        } else {
          const zoom = store.document.viewport.zoom;
          const box = { ...startBox, x: startBox.x + dx, y: startBox.y + dy };
          const snap = snapBox(box, targets, SNAP_PX / zoom);
          if (snap.x) dx += snap.x.d;
          own = this.#host.moveSnap?.(elements, dx, dy, false) ?? null;
          // Lined up by its feature: the guides only line it up across.
          const y = own?.dy === undefined ? snap.y : null;
          dy = own?.dy ?? dy + (y?.d ?? 0);
          const moved = { ...startBox, x: startBox.x + dx, y: startBox.y + dy };
          guides = guidesFor(moved, targets, [snap.x, y], 0.5 / zoom);
        }
        apply(dx, dy, own?.edit);
        this.#host.show({ ...own?.overlay, mode: 'move', guides });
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
