// The Library: icon packs (IconifyJSON) and icon sources, searched and inserted as pictures.

export { createLibraryCommands, type LibraryCommands, type LibraryHost } from './api';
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
