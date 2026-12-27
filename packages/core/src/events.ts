// The editor's events: `editor.on(type, listener)` hands each type to the part that fires it.
// The frame loop fires `viewport` and `draw` through `drawn()`.

import type { EditorChangeEvent } from './api';
import type { ContextMenuEvent } from './context/target';
import type { ImageProblemEvent } from './image/problems';
import type { EditorActivity } from './input/activity';
import type { Viewport } from './input/viewport';
import type { ReadingPage } from './reading';
import type { LinkRequest, TextSelection } from './richtext/selection';
import type { SelectionChangeEvent } from './selection/selection';
import type { Frozen } from './store';
import type { TableCell } from './table/active-cell';
import type { ThemeChangeEvent } from './theme';
import type { ToolChangeEvent } from './tools';

export type EditorEventType =
  | 'change'
  | 'viewport'
  | 'selectionchange'
  | 'toolchange'
  | 'contextmenu'
  | 'activity'
  | 'textselection'
  | 'linkrequest'
  | 'themechange'
  | 'readingchange'
  | 'tablecellchange'
  | 'librarychange'
  | 'imageproblem'
  | 'draw';

type On<E> = (listener: (event: E) => void) => () => void;

/** The parts that fire events of their own. */
export interface EventSources {
  change: On<EditorChangeEvent>;
  selectionchange: On<SelectionChangeEvent>;
  toolchange: On<ToolChangeEvent>;
  contextmenu: On<ContextMenuEvent>;
  activity: On<Readonly<EditorActivity>>;
  textselection: On<TextSelection | null>;
  linkrequest: On<LinkRequest>;
  themechange: On<ThemeChangeEvent>;
  readingchange: On<ReadingPage | null>;
  tablecellchange: On<TableCell | null>;
  librarychange: On<void>;
  imageproblem: On<ImageProblemEvent>;
}

export class EditorEvents {
  readonly #sources: EventSources;
  readonly #viewport = new Set<(viewport: Frozen<Viewport>) => void>();
  readonly #draw = new Set<() => void>();
  #shown: Frozen<Viewport>;

  /** `viewport`: the one the canvas starts at, which fires no event. */
  constructor(sources: EventSources, viewport: Frozen<Viewport>) {
    this.#sources = sources;
    this.#shown = viewport;
  }

  on(type: EditorEventType, listener: (event: never) => void): () => void {
    if (type === 'viewport' || type === 'draw') {
      const set = (type === 'viewport' ? this.#viewport : this.#draw) as Set<unknown>;
      set.add(listener);
      return () => set.delete(listener);
    }
    return (this.#sources[type] as On<unknown>)(listener as (event: unknown) => void);
  }

  /** After each frame: `draw`, and `viewport` when it was drawn at a new pan or zoom. */
  drawn(viewport: Frozen<Viewport>): void {
    for (const listener of [...this.#draw]) listener();
    const shown = this.#shown;
    if (viewport.x === shown.x && viewport.y === shown.y && viewport.zoom === shown.zoom) {
      return;
    }
    this.#shown = viewport;
    for (const listener of [...this.#viewport]) listener(viewport);
  }

  clear(): void {
    this.#viewport.clear();
    this.#draw.clear();
  }
}
