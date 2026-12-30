// The keyboard shortcuts (keys.ts) wired to the editor's parts: which part each key calls.

import type { Clipboard } from '../clipboard/api';
import type { ClipboardAction } from '../clipboard/events';
import type { Connector } from '../connect/api';
import type { ContextRequests } from '../context/requests';
import type { Images } from '../image/api';
import type { InputController } from '../input/controller';
import type { ControlKeys } from '../input/controls';
import type { DocumentStore } from '../store';
import type { ActiveCell } from '../table/active-cell';
import type { TableCommands } from '../table/api';
import type { Typing } from '../text/typing';
import { isToolId, type Toolbox } from '../tools';
import type { Elements } from './api';
import { bindKeys } from './keys';
import type { Selection } from './selection';

export interface EditorKeyParts {
  readonly store: DocumentStore;
  readonly input: InputController;
  readonly controls: ControlKeys;
  readonly selection: Selection;
  readonly elements: Elements;
  readonly clipboard: Clipboard;
  readonly clipboardKey: (action: ClipboardAction) => void;
  readonly groups: { run(action: 'group' | 'ungroup', origin: 'user' | 'api'): void };
  readonly tools: Toolbox;
  readonly typing: Typing;
  readonly connector: Connector;
  readonly context: ContextRequests;
  readonly images: Images;
  readonly activeCell: ActiveCell;
  readonly tables: Pick<TableCommands, 'moveTableRow' | 'moveTableColumn'>;
}

/** Listens for the editor's shortcuts on `container`. Returns a function that stops listening. */
export function bindEditorKeys(container: HTMLElement, parts: EditorKeyParts): () => void {
  const { store, input, selection, elements, clipboard, groups, tools, typing, images } = parts;
  return bindKeys(container, {
    busy: () => input.gesturing,
    hasSelection: () => selection.size > 0,
    undo: () => store.undo(),
    redo: () => store.redo(),
    deleteSelection: () => elements.deleteSelection(),
    duplicateSelection: () => elements.duplicateSelection(),
    clipboard: parts.clipboardKey,
    group: (action) => groups.run(action, 'user'),
    style: (action) => {
      if (action === 'copy') clipboard.commands.copyStyle();
      else clipboard.commands.pasteStyle();
    },
    nudge: (dx, dy, repeat) => elements.nudge(dx, dy, repeat),
    clearSelection: () => selection.set([], store.document),
    moveCell: (rows, cols) => parts.activeCell.move(store.document, rows, cols),
    clearCell: () => parts.activeCell.set(store.document, null),
    moveCellLine: (rows, cols) => {
      const cell = parts.activeCell.cell;
      if (!cell) return false;
      if (rows !== 0) parts.tables.moveTableRow(cell.id, cell.row, cell.row + rows);
      else parts.tables.moveTableColumn(cell.id, cell.col, cell.col + cols);
      return true;
    },
    tool: () => tools.tool,
    // I opens the file picker: pictures are inserted, not drawn with a tool.
    hasTool: (tool) => isToolId(tool) || (tool === 'image' && images.ready),
    setTool: (tool) => {
      if (tool === 'image') images.commands.pickImages();
      else if (isToolId(tool)) tools.pick(tool);
    },
    pressesControl: (event) => parts.controls.takes(event),
    // A table types into its active cell.
    editSelection: () => {
      if (selection.size !== 1) return false;
      const id = selection.ids[0] as string;
      const cell = parts.activeCell.cell;
      return typing.edit(id, undefined, cell?.id === id ? cell : undefined);
    },
    connect: (back) => parts.connector.tab(back),
    contextMenu: () => parts.context.keyboard(),
  });
}
