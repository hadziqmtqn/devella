// Where typing starts: `editText` and `editTableCell`, Enter on a selected block, a double-click
// with the select tool, and a block just placed. Typing in another block ends first (and selects
// that block); then this block is selected and the textarea opens over the right part of it: a
// table's cell, a to-do list's line (the list picks it, see `Todos.edit`) or a shape's label,
// or a line's or a picture's caption, which the first keystroke makes.

import { captionOnFirstKey } from '../image/editing';
import type { PointerInfo } from '../input/controller';
import type { LineDefaults } from '../lines/commands';
import { lineLabelOnFirstKey } from '../lines/editing';
import type { Document, Element } from '../model';
import { ruledSpot } from '../ruled/placement';
import { elementsById, originOf } from '../selection/hit';
import type { Selection } from '../selection/selection';
import type { ShapeDefaults } from '../shapes/commands';
import { labelOnFirstKey } from '../shapes/editing';
import type { DocumentStore, Frozen } from '../store';
import { tableCellTarget } from '../table/editing';
import { tableCellAt } from '../table/hit';
import type { CellRef } from '../table/layout';
import type { Todos } from '../todo/api';
import type { TodoField } from '../todo/editing';
import { addTextBlock, type Placement, type TextDefaults } from './commands';
import type { EditTarget } from './edit-target';
import { editKey, type TextEditing } from './editing';
import { editTargetOf } from './targets';

/** The editor's commands that start typing. */
export interface TypingCommands {
  /**
   * Starts typing into text box, sticky note, shape or to-do list `id` (a rectangle, ellipse,
   * diamond, line or arrow gets its label; a line's sits half-way along it) and selects it. Esc or a click outside ends it. In a to-do list,
   * `field` is the line: `'title'` or an item's index (default: the last item, or the title when
   * there is none). Returns false when `id` is not an unlocked block with text, or the list has
   * no such line.
   */
  editText(id: string, field?: TodoField): boolean;
  /**
   * Starts typing into the cell at `row`, `col` of table `id` and selects the table. Tab and
   * Shift + Tab move between cells; Tab on the last cell adds a row. Returns false when `id` is
   * not an unlocked table or has no such cell.
   */
  editTableCell(id: string, row: number, col: number): boolean;
}

export interface TypingHost {
  readonly store: DocumentStore;
  readonly selection: Selection;
  readonly editing: TextEditing;
  /** The to-do lists, which pick the line typing starts in. */
  readonly todos: Todos;
  /** What a new text box looks like: a double-click on empty paper makes one. */
  text(): TextDefaults;
  /** What a new shape label looks like. */
  shape(): ShapeDefaults;
  /** What a new line or arrow label looks like. */
  line(): LineDefaults;
}

export class Typing {
  readonly #host: TypingHost;
  readonly commands: TypingCommands;

  constructor(host: TypingHost) {
    this.#host = host;
    this.commands = {
      editText: (id, field) => {
        const el = this.#element(id);
        if (el?.type === 'todo') return host.todos.edit(id, field);
        return el?.type !== 'table' && this.edit(id);
      },
      editTableCell: (id, row, col) =>
        this.#element(id)?.type === 'table' && this.edit(id, undefined, { row, col }),
    };
  }

  /**
   * Starts typing into block `id` and selects it: a table into `cell` (default: its first), any
   * block into `target`, one part of it. `key` is the undo key the block was just made under, if
   * it was. A to-do list picks its line. False when `id` is not an unlocked block with text.
   */
  edit(id: string, key?: string, cell?: CellRef, target?: EditTarget): boolean {
    const { store, selection, editing, todos } = this.#host;
    const el = this.#element(id);
    if (!el || el.locked || !editTargetOf(el)) return false;
    if (el.type === 'todo' && !target) return todos.edit(id, undefined, key);
    // Another block's edit ends first (and selects that block), then this one is selected.
    if (editing.editing !== id) editing.commit();
    selection.set([id], store.document);
    const prepare =
      labelOnFirstKey(el, this.#host.shape()) ??
      lineLabelOnFirstKey(el, this.#host.line()) ??
      captionOnFirstKey(el);
    const part = target ?? (cell && el.type === 'table' ? tableCellTarget(cell) : undefined);
    return editing.start(id, { key, prepare, target: part });
  }

  /**
   * A double-click with the select tool: on a block, typing starts where it was (a to-do list's
   * line, a table's cell); on empty paper or canvas, in a new text box there.
   */
  doubleClick(pointer: PointerInfo, el: Frozen<Element> | null): void {
    const { store } = this.#host;
    if (el) {
      this.editAt(pointer, el);
      return;
    }
    const key = editKey();
    let id = '';
    store.change(
      (draft) => {
        id = addTextBlock(draft, ruledPlacement(draft.document, pointer), this.#host.text());
      },
      { origin: 'user', key },
    );
    this.edit(id, key);
  }

  /** Starts typing in `el` where `pointer` is: a to-do list's line, a table's cell. */
  editAt(pointer: PointerInfo, el: Frozen<Element>): boolean {
    const { store, todos } = this.#host;
    if (el.type === 'todo') return todos.edit(el.id, todos.lineAt(el, pointer.world));
    const doc = store.document;
    const cell = el.type === 'table' ? tableCellAt(el, originOf(doc, el), pointer.world) : null;
    return this.edit(el.id, undefined, cell ?? undefined);
  }

  #element(id: string): Frozen<Element> | undefined {
    return elementsById(this.#host.store.document).get(id);
  }
}

// A double-click on ruled paper writes on the rule under it, as the text tool does; Alt freely.
function ruledPlacement(doc: Frozen<Document>, pointer: PointerInfo): Placement {
  const spot = pointer.alt ? null : ruledSpot(doc, pointer.world);
  return spot
    ? { point: pointer.world, ruled: { x: spot.x, rule: spot.rule, spacing: spot.spacing } }
    : { point: pointer.world };
}
