// The Library in a mounted editor: its own packs and sources, inserting through the editor's
// picture import. editor.ts makes this once and spreads its commands into the editor.

import type { Images } from '../image/api';
import type { ImageOptions } from '../image/mount';
import { createLibraryCommands, type LibraryCommands } from './api';
import { IconLibrary } from './registry';

export interface EditorLibrary {
  readonly commands: LibraryCommands;
  onChange(listener: () => void): () => void;
}

export function createEditorLibrary(
  images: Images,
  options: Pick<ImageOptions, 'svgSanitizer'>,
): EditorLibrary {
  const library = new IconLibrary();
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
  return { commands, onChange: (listener) => library.onChange(listener) };
}
