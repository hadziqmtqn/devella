// Pages (sheets): paper sizes, adding and reordering, paper and canvas settings, and where each
// page sits in free and notebook layout. Runs without a DOM; the editor wires it to the store.

export { createPageCommands, type PageCommands } from './api';
export {
  type AddSheetOptions,
  addSheet,
  type PaperChange,
  removeSheet,
  reorderSheet,
  setCanvas,
  setLayoutMode,
  setSheetPaper,
  setSheetSize,
} from './commands';
export {
  FREE_LAYOUT_GAP,
  type LayoutMode,
  pageOrder,
  type SheetOrigin,
  sheetOrigins,
} from './layout';
export {
  type Orientation,
  PAPER_SIZES_MM,
  type PaperSizeInput,
  type PaperSizeName,
  paperDefaults,
  paperSize,
  sheetSize,
} from './paper';
