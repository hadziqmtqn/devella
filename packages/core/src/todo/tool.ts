// The to-do tool: a click makes a to-do list where it lands, a drag makes one as wide as the
// drag, and typing starts at once in its first item (Enter adds the next).

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { Box } from '../model/geometry';
import type { ToolOverlay } from '../selection/overlay';
import type { DocumentStore } from '../store';
import { addTodo, insertTodoItem, type TodoDefaults } from './commands';

/** Screen px a press must travel to make a list of the dragged width instead of the default. */
const DRAG_PX = 8;

export interface TodoToolHost {
  readonly store: DocumentStore;
  /** Shows the box being dragged. */
  show(state: ToolOverlay): void;
  defaults(): TodoDefaults;
  /** The title of a new list. */
  title(): string;
  /** A new undo key: making the list and typing its items share it, so they are one step. */
  editKey(): string;
  /** Starts typing into item `index` of list `id`, made under undo key `key`. */
  editItem(id: string, index: number, key: string): void;
  /** A list was placed: the editor goes back to the select tool. */
  placed(): void;
}

export class TodoTool implements Tool {
  readonly id = 'todo';
  readonly cursor = 'crosshair';
  readonly #host: TodoToolHost;

  constructor(host: TodoToolHost) {
    this.#host = host;
  }

  deactivate(): void {
    this.#host.show({});
  }

  down(start: PointerInfo): Gesture {
    const host = this.#host;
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
        const travelled = Math.hypot(p.screen.x - start.screen.x, p.screen.y - start.screen.y);
        if (!to && travelled < DRAG_PX) return;
        to = p;
        host.show({ place: box(p) });
      },
      end: () => {
        host.show({});
        const key = host.editKey();
        let id = '';
        host.store.change(
          (draft) => {
            id = addTodo(
              draft,
              { point: start.world, to: to?.world },
              host.defaults(),
              host.title(),
            );
            insertTodoItem(draft, id);
          },
          { origin: 'user', key },
        );
        host.placed();
        host.editItem(id, 0, key);
      },
      cancel: () => host.show({}),
    };
  }
}
