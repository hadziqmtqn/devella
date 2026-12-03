// The text and sticky note tools: a click makes a block where it lands, a drag makes one of that
// size, and typing starts at once. A click on an existing text or note types into it instead.

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { Box } from '../model/geometry';
import type { SpatialIndex } from '../render/spatial';
import { hitTest } from '../selection/hit';
import type { ToolOverlay } from '../selection/overlay';
import type { DocumentStore } from '../store';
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
  /** A block was placed: the editor goes back to the select tool. */
  placed(): void;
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

  deactivate(): void {
    this.#host.show({});
  }

  down(start: PointerInfo): Gesture {
    const host = this.#host;
    const doc = host.store.document;
    const hit = hitTest(doc, host.index(), start.world, HIT_PX / doc.viewport.zoom);
    const existing =
      hit && !hit.locked && (hit.type === 'text' || hit.type === 'note') ? hit : null;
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
      end: () => {
        host.show({});
        if (existing && !to) {
          host.edit(existing.id);
          host.placed();
          return;
        }
        const at: Placement = { point: start.world, to: to?.world };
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
      cancel: () => host.show({}),
    };
  }
}

function dragged(start: PointerInfo, p: PointerInfo): number {
  return Math.hypot(p.screen.x - start.screen.x, p.screen.y - start.screen.y);
}
