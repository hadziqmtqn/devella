// The text and sticky note tools: a click makes a block where it lands, a drag makes one of that
// size, and typing starts at once. A click on an existing text box, note, to-do list or table
// types into it instead (a to-do's line, a table's cell; prototype, 11 Dec).

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { Element } from '../model';
import type { Box, Point } from '../model/geometry';
import type { SpatialIndex } from '../render/spatial';
import type { RuledSpot } from '../ruled/placement';
import type { RulePreview } from '../ruled/preview';
import { hitTest } from '../selection/hit';
import type { ToolOverlay } from '../selection/overlay';
import type { DocumentStore, Frozen } from '../store';
import {
  addNote,
  addTextBlock,
  type NoteDefaults,
  type Placement,
  type TextDefaults,
} from './commands';

/** Screen px a press must travel to make a block of the dragged size instead of the default. */
const DRAG_PX = 8;
/** Screen px around the pointer that still hits a block. */
const HIT_PX = 6;

/** Blocks a click with the text or note tool types into instead of placing a new one on top. */
const TYPED_INTO: ReadonlySet<string> = new Set(['text', 'note', 'todo', 'table']);

export interface PlaceHost {
  readonly store: DocumentStore;
  /** The spatial index, in step with the current document. */
  index(): SpatialIndex;
  /** Shows the box being dragged. */
  show(state: ToolOverlay): void;
  text(): TextDefaults;
  note(): NoteDefaults;
  /** A new undo key: the block's creation and its typing share it, so they are one step. */
  editKey(): string;
  /** Starts typing in a block; `key` is the undo key it was just made under, if it was. */
  edit(id: string, key?: string): void;
  /** Starts typing in a block already there, where the pointer is (a to-do's line, a cell). */
  editAt(pointer: PointerInfo, el: Frozen<Element>): void;
  /** A block was placed: the editor goes back to the select tool. */
  placed(): void;
  /**
   * Where text written at world point `p` sits on ruled paper, and its preview; null off ruled
   * paper (ruled/gesture.ts). Not asked while Alt is held, which places text freely.
   */
  spot?(p: Point): { spot: RuledSpot; preview: RulePreview } | null;
}

export class PlaceTool implements Tool {
  readonly id: 'text' | 'note';
  readonly cursor: string;
  readonly #host: PlaceHost;

  constructor(kind: 'text' | 'note', host: PlaceHost) {
    this.id = kind;
    this.cursor = kind === 'text' ? 'text' : 'crosshair';
    this.#host = host;
  }

  #preview = '';

  deactivate(): void {
    this.#preview = '';
    this.#host.show({});
  }

  /** The text tool over ruled paper: the rule the text will sit on, and where it starts. */
  hover(pointer: PointerInfo): void {
    if (this.id !== 'text') return;
    const found = pointer.alt ? null : (this.#host.spot?.(pointer.world) ?? null);
    const rule = found?.preview;
    const key = rule ? `${rule.x}|${rule.y}|${rule.x2}` : '';
    if (key === this.#preview) return;
    this.#preview = key;
    this.#host.show(rule ? { rule } : {});
  }

  down(start: PointerInfo): Gesture {
    const host = this.#host;
    const doc = host.store.document;
    const hit = hitTest(doc, host.index(), start.world, HIT_PX / doc.viewport.zoom);
    const existing = hit && !hit.locked && TYPED_INTO.has(hit.type) ? hit : null;
    let to: PointerInfo | null = null;
    const box = (p: PointerInfo): Box => ({
      x: Math.min(start.world.x, p.world.x),
      y: Math.min(start.world.y, p.world.y),
      width: Math.abs(p.world.x - start.world.x),
      height: Math.abs(p.world.y - start.world.y),
    });

    return {
      cursor: this.cursor,
      move: (p) => {
        if (!to && dragged(start, p) < DRAG_PX) return;
        to = p;
        host.show({ place: box(p) });
      },
      end: (p) => {
        this.#preview = '';
        host.show({});
        if (existing && !to) {
          host.placed();
          host.editAt(start, existing);
          return;
        }
        const at: Placement = { point: start.world, to: to?.world };
        // On ruled paper text sits on the rule under where it starts; Alt places it freely.
        if (this.id === 'text' && !p.alt) {
          const from = to
            ? { x: Math.min(start.world.x, to.world.x), y: start.world.y }
            : start.world;
          const spot = host.spot?.(from)?.spot;
          if (spot) at.ruled = { x: spot.x, rule: spot.rule, spacing: spot.spacing };
        }
        const key = host.editKey();
        let id = '';
        host.store.change(
          (draft) => {
            id =
              this.id === 'text'
                ? addTextBlock(draft, at, host.text())
                : addNote(draft, at, host.note());
          },
          { origin: 'user', key },
        );
        host.placed();
        host.edit(id, key);
      },
      cancel: () => {
        this.#preview = '';
        host.show({});
      },
    };
  }
}

function dragged(start: PointerInfo, p: PointerInfo): number {
  return Math.hypot(p.screen.x - start.screen.x, p.screen.y - start.screen.y);
}

/** Defaults for new text boxes, as the spec's `setTool('text', { font, fontSize, color })`. */
export interface TextToolOptions {
  /** Font family, for example 'Patrick Hand' (the default) or 'Caveat'. */
  font?: string;
  /** Px. Default 24. */
  fontSize?: number;
  /** Text colour: hex, or 'auto' (the default: dark on paper, light on a dark canvas). */
  color?: string;
  align?: 'left' | 'center' | 'right';
  lineHeight?: number;
  /** Natural handwriting (true) or uniform letters (the default for new text boxes and notes). */
  natural?: boolean;
}

/** Defaults for new sticky notes. */
export interface NoteToolOptions extends Omit<TextToolOptions, 'color'> {
  /** The note's colour: one of `NOTE_COLORS` (default yellow) or any hex. */
  color?: string;
  /** Text colour, hex or 'auto' (the default). */
  ink?: string;
  /** A push pin instead of tape. */
  pinned?: boolean;
}

// Options from `setTool` merged into what new blocks look like; values of the wrong type are
// ignored, so a bad option can't make a document that fails to load.

/** Text options merged into a block's text style (tables and to-do lists use it too). */
export function styleFrom(base: TextDefaults['style'], o: TextToolOptions): TextDefaults['style'] {
  const style = { ...base };
  if (typeof o.font === 'string' && o.font) style.font = o.font;
  if (positive(o.fontSize)) style.fontSize = o.fontSize;
  if (typeof o.color === 'string' && o.color) style.color = o.color;
  if (o.align === 'left' || o.align === 'center' || o.align === 'right') style.align = o.align;
  if (positive(o.lineHeight)) style.lineHeight = o.lineHeight;
  if (o.natural === true) style.natural = true;
  else if (o.natural === false) delete style.natural;
  return style;
}

/** Options from `setTool('text', …)` merged into what new text boxes look like. */
export function textDefaults(base: TextDefaults, o: TextToolOptions): TextDefaults {
  return { style: styleFrom(base.style, o) };
}

/** Options from `setTool('note', …)` merged into what new sticky notes look like. */
export function noteDefaults(base: NoteDefaults, o: NoteToolOptions): NoteDefaults {
  const { color, ink, pinned, ...text } = o;
  return {
    style: styleFrom(base.style, { ...text, color: ink }),
    color: typeof color === 'string' && color ? color : base.color,
    pinned: typeof pinned === 'boolean' ? pinned : base.pinned,
  };
}

/** A finite number above zero. */
export const positive = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0;
