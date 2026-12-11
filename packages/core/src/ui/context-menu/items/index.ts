// The built-in sections of the context menu, one module per kind of target or block.

import type { MenuRegistry, MenuSection } from '../registry';
import { archiveSections } from './archive';
import { canvasSections } from './canvas';
import { clipboardSections } from './clipboard';
import { exportSections } from './export';
import { imageSections } from './image';
import { inkSections } from './ink';
import { pageSections } from './page';
import { selectionSections } from './selection';
import { shapeSections } from './shapes';
import { stickerSections } from './sticker';
import { tableSections } from './table';
import { tapeSections } from './tape';
import { textSections } from './text';
import { todoSections } from './todo';

export const BUILT_IN_SECTIONS: readonly MenuSection[] = [
  ...textSections,
  ...shapeSections,
  ...todoSections,
  ...inkSections,
  ...tapeSections,
  ...tableSections,
  ...imageSections,
  ...selectionSections,
  ...clipboardSections,
  ...stickerSections,
  ...pageSections,
  ...canvasSections,
  ...exportSections,
  ...archiveSections,
];

/** Adds the built-in sections to `registry`. */
export function addBuiltInSections(registry: MenuRegistry): void {
  for (const section of BUILT_IN_SECTIONS) registry.add(section);
}
