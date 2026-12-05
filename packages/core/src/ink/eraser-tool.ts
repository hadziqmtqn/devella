// The stroke eraser: press and drag over ink. Each pen stroke, highlighter stroke or washi tape the
// path passes within 8 screen px of fades while the press lasts (the prototype's feedback); on
// release they are erased whole, in one store change, so one undo brings them all back. Esc puts
// them back as they were. Other blocks are left alone: Delete removes those.

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { Point } from '../model/geometry';
import type { SpatialIndex } from '../render/spatial';
import type { DocumentStore } from '../store';
import { samplesOf } from './capture';
import { eraseInk } from './commands';
import { ERASER_PX, inkUnder } from './eraser';

export interface EraserToolHost {
  readonly store: DocumentStore;
  /** The spatial index, in step with the current document. */
  index(): SpatialIndex;
  /** Shows the ink `ids` faded, and the rest as drawn. */
  fade(ids: readonly string[]): void;
}

export class EraserTool implements Tool {
  readonly id = 'eraser';
  readonly cursor = 'cell';
  readonly #host: EraserToolHost;

  constructor(host: EraserToolHost) {
    this.#host = host;
  }

  down(start: PointerInfo): Gesture {
    const { store, fade } = this.#host;
    const zoom = store.document.viewport.zoom;
    const reach = ERASER_PX / zoom;
    const hits = new Set<string>();
    let last: Point = start.world;

    const pass = (p: PointerInfo): void => {
      const before = hits.size;
      const index = this.#host.index();
      for (const s of samplesOf(p, zoom)) {
        const at = { x: s.x, y: s.y };
        for (const id of inkUnder(store.document, index, last, at, reach)) hits.add(id);
        last = at;
      }
      if (hits.size !== before) fade([...hits]);
    };
    pass(start);

    return {
      cursor: this.cursor,
      move: pass,
      end: (p) => {
        pass(p);
        // Erased first: the faded strokes leave in the frame this change draws, never flashing back.
        if (hits.size > 0) store.change((draft) => void eraseInk(draft, hits), { origin: 'user' });
        fade([]);
      },
      cancel: () => fade([]),
    };
  }
}
