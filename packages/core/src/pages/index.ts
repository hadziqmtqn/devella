// Pages (sheets): paper sizes, adding and reordering, paper and canvas settings, and where each
// page sits in free and notebook layout. Runs without a DOM; the editor wires it to the store.

export { createPageCommands, type PageCommands } from './api';
export {
  type AddSheetOptions,
  addSheet,
  duplicateSheet,
  type PaperChange,
  removeSheet,
  renameSheet,
  reorderSheet,
  setCanvas,
  setLayoutMode,
  setSheetPaper,
  setSheetSize,
} from './commands';
export { addCover, type CoverChange, coverOf, isCover, setSheetCover } from './cover';
export {
  FREE_LAYOUT_GAP,
  type LayoutMode,
  mostVisibleSheet,
  nearestSheet,
  pageOrder,
  type SheetOrigin,
  sheetBox,
  sheetOrigins,
} from './layout';
export { isUnviewed, OpeningView, openingView, openingViewport } from './opening';
export {
  CANVAS_COLORS,
  COVER_COLORS,
  COVER_PATTERNS,
  type CoverPattern,
  hasRules,
  type Orientation,
  PAPER_COLORS,
  PAPER_SIZES_MM,
  type PaperSizeInput,
  type PaperSizeName,
  paperDefaults,
  paperSize,
  RULED_TEMPLATES,
  sheetSize,
} from './paper';
export { type ReadingGroup, readingOrder } from './reading';
