// Find: searching the document's words (DOM-free) and the editor's find commands.

export type { FindCommands, FindHit } from './api';
export { partBox } from './boxes';
export {
  type FindMatch,
  type FindPart,
  findInDocument,
  queryPattern,
  type SearchablePart,
  searchableParts,
} from './search';
