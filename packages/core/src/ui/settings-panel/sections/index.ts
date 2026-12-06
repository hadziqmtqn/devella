// Which sections the panel shows for its target: blocks.ts for selected blocks, places.ts for a
// page or the canvas, tool.ts for a drawing tool. Pure: builds data.

import type { Editor } from '../../../api';
import type { Translate } from '../../../i18n';
import type { ThemeSetting } from '../../../theme';
import type { RecentColors } from '../../strip/recent';
import type { PanelSection } from '../model';
import type { PanelTarget } from '../target';
import { blockSections } from './blocks';
import { canvasSections, pageSections } from './places';
import { toolSections } from './tool';

export interface SectionContext {
  readonly editor: Editor;
  readonly t: Translate;
  readonly recent: RecentColors;
  /** The Theme control: the user picked `theme` (remembered in the browser). */
  chooseTheme(theme: ThemeSetting): void;
  /** A setting that is not in the document changed (a tool's): build the panel again. */
  changed(): void;
}

export function panelSections(context: SectionContext, target: PanelTarget): PanelSection[] {
  const { editor, t, recent, changed } = context;
  switch (target.kind) {
    case 'selection':
      return blockSections({ editor, t, ids: target.ids, elements: target.elements });
    case 'tool':
      return toolSections({ editor, t, tool: target.tool, recent, changed });
    case 'page':
      return pageSections(editor, t, target.sheet);
    case 'canvas':
      return canvasSections(editor, t, editor.getDocument(), context.chooseTheme);
  }
}
