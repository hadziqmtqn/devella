// Which sections the panel shows for its target: blocks.ts for selected blocks or a tool's
// defaults, places.ts for a page or the canvas. Pure: builds data.

import type { Editor } from '../../../api';
import type { Translate } from '../../../i18n';
import type { ThemeSetting } from '../../../theme';
import { selectionScope } from '../../props/selection';
import { toolScope } from '../../props/tool';
import type { PanelSection } from '../model';
import type { PanelTarget } from '../target';
import { styleSections } from './blocks';
import { canvasSections, pageSections } from './places';

export interface SectionContext {
  readonly editor: Editor;
  readonly t: Translate;
  /** Shortcuts in tooltips are written the Mac way. */
  readonly mac: boolean;
  /** Opens the link box for the selection (the quick-settings bubble's), when there is one. */
  readonly openLink?: () => void;
  /** The Theme control: the user picked `theme` (remembered in the browser). */
  chooseTheme(theme: ThemeSetting): void;
  /** A setting that is not in the document changed (a tool's): build the panel again. */
  changed(): void;
}

export function panelSections(context: SectionContext, target: PanelTarget): PanelSection[] {
  const { editor, t, changed, mac, openLink } = context;
  const extras = openLink ? { mac, openLink } : { mac };
  switch (target.kind) {
    case 'selection':
      return styleSections(
        selectionScope({ editor, t, ids: target.ids, elements: target.elements, changed }),
        extras,
      );
    case 'tool':
      return styleSections(toolScope({ editor, t, tool: target.tool, changed }), extras);
    case 'page':
      return pageSections(editor, t, target.sheet);
    case 'canvas':
      return canvasSections(editor, t, editor.getDocument(), context.chooseTheme);
  }
}
