// The Library: icon packs (IconifyJSON) and icon sources, searched and inserted as pictures.

export { createLibraryCommands, type LibraryCommands, type LibraryHost } from './api';
export {
  iconNameOf,
  MAX_PACK_ICONS,
  MAX_SVG_BYTES,
  MAX_ZIP_BYTES,
  type NamedBlob,
  packFromSvgFiles,
  packPrefixFor,
  type SvgFileProblem,
  type SvgPackOptions,
  type SvgPackResult,
  svgToIcon,
} from './convert';
export {
  type IconifyAlias,
  type IconifyIcon,
  type IconifyInfo,
  type IconifyJSON,
  IconPackError,
  iconSvg,
  type ResolvedIcon,
  readIconPack,
  resolveIcon,
} from './iconify';
export type { MakeIconPackResult, OwnPackCommands } from './own';
export {
  IconLibrary,
  type IconPackInfo,
  type IconPackKind,
  type IconResult,
  type IconSearchOptions,
  type IconSearchResult,
  type IconSource,
  type IconSourceInfo,
  type IconSourceItem,
  type IconSourceSearch,
} from './registry';
export { type IconPackStore, memoryIconPacks } from './store';
