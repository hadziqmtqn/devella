// The Library in a mounted editor: its own packs and sources, inserting through the editor's
// picture import. editor.ts makes this once and spreads its commands into the editor.

import type { Images } from '../image/api';
import type { ImageOptions } from '../image/mount';
import { createLibraryCommands, type LibraryCommands } from './api';
import { createOwnPacks, type OwnPackCommands } from './own';
import { IconLibrary } from './registry';
import { type IconPackStore, memoryIconPacks } from './store';

export interface EditorLibrary {
  readonly commands: LibraryCommands & OwnPackCommands;
  onChange(listener: () => void): () => void;
  destroy(): void;
}

export function createEditorLibrary(
  images: Images,
  options: Pick<ImageOptions, 'svgSanitizer'> & { iconPacks?: IconPackStore },
  /** The name a pack made without one gets. */
  defaultPackName: () => string,
): EditorLibrary {
  const library = new IconLibrary();
  const own = createOwnPacks(
    { library, sanitize: options.svgSanitizer, store: options.iconPacks ?? memoryIconPacks() },
    defaultPackName,
  );
  void own.load();
  const commands = createLibraryCommands({
    library,
    canImportSvg: () => images.ready && options.svgSanitizer !== undefined,
    async insertSvg(svg, fileName, source, at) {
      const file = new Blob([svg], { type: 'image/svg+xml' }) as Blob & { name: string };
      Object.defineProperty(file, 'name', { value: fileName });
      const icon = source && { source, autoTint: /currentColor/i.test(svg) };
      const result = await images.insert([file], at, 'user', icon);
      return result.ids[0] ?? null;
    },
  });
  return {
    commands: { ...commands, ...own.commands },
    onChange: (listener) => library.onChange(listener),
    destroy: () => own.destroy(),
  };
}
