// What the format bubble holds (spec, "Teks kaya"): the text sizes S to XL (the block's own size
// is plain text, the others headings), bold, underline and link with their shortcuts, the five
// highlighter colours and a button that removes the highlight. Built from the format of the
// selection; every button calls the public format commands. Pure apart from those calls.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import {
  type HeadingSize,
  headingToggle,
  type TextFormatState,
  toggledFormat,
} from '../../richtext/format';
import { HIGHLIGHTS } from '../../richtext/highlights';
import { pageLinkSuggestions } from '../../richtext/links';
import type { Shortcut } from '../../shortcuts/editing';
import { TEXT_SHORTCUTS } from '../../shortcuts/text';
import { TEXT_SIZES } from '../../text/style';
import { toggle } from '../bubble/contents/chips';
import { type BarEntry, joinGroups } from '../bubble/model';
import { formatShortcut } from '../context-menu/shortcuts';

export interface FormatContext {
  readonly editor: Editor;
  readonly t: Translate;
  /** Shortcuts are written the Mac way. */
  readonly mac: boolean;
  /** The format of the selection. */
  readonly state: TextFormatState;
  /** The text size of the block typed in, px. */
  readonly baseSize: number;
  /** The link box closed (applied or not): typing goes on. */
  done(): void;
}

const SIZES = Object.keys(TEXT_SIZES) as HeadingSize[];

/** The size the selection shows at: its heading's, or else the block's own. */
export function activeSize(state: TextFormatState, baseSize: number): HeadingSize | null {
  return state.heading ?? SIZES.find((size) => TEXT_SIZES[size] === baseSize) ?? null;
}

/** The bubble's entries for the selection. */
export function formatEntries(context: FormatContext): BarEntry[] {
  const { editor, t, mac, state, baseSize } = context;
  const withKey = (label: string, shortcut: Shortcut) =>
    t('format.withShortcut', { label, shortcut: formatShortcut(shortcut, mac, t) });
  const active = activeSize(state, baseSize);
  // The paragraph sizes read as their px (18, 24, 32, 44), as in the prototype.
  const sizes = SIZES.map((size) => {
    const px = TEXT_SIZES[size];
    return toggle(
      `size-${size}`,
      px === baseSize ? t('format.normal', { size: px }) : t('format.heading', { size: px }),
      { text: String(px) },
      active === size,
      () => editor.formatText(headingToggle(size, state)),
    );
  });
  const marks: BarEntry[] = [
    toggle(
      'bold',
      withKey(t('bubble.bold'), TEXT_SHORTCUTS.bold),
      { icon: 'bold' },
      state.bold,
      () => editor.formatText(toggledFormat('bold', state)),
    ),
    toggle(
      'underline',
      withKey(t('bubble.underline'), TEXT_SHORTCUTS.underline),
      { icon: 'underline' },
      state.underline,
      () => editor.formatText(toggledFormat('underline', state)),
    ),
    {
      kind: 'field',
      id: 'link',
      label: withKey(t('bubble.link'), TEXT_SHORTCUTS.link),
      face: { icon: 'link' },
      pressed: state.link !== null,
      value: state.link ?? '',
      placeholder: t('bubble.linkPlaceholder'),
      apply: (value) => {
        const link = value.trim();
        editor.formatText({ link: link === '' ? null : link });
        context.done();
      },
      cancel: () => context.done(),
      suggest: (value) => pageLinkSuggestions(editor.getDocument(), value),
    },
  ];
  const highlights: BarEntry[] = (
    Object.entries(HIGHLIGHTS) as [keyof typeof HIGHLIGHTS, string][]
  ).map(([name, color]) =>
    toggle(
      `highlight-${name}`,
      t(`format.highlight.${name}`),
      { color },
      state.highlight === color,
      () => editor.formatText({ highlight: state.highlight === color ? null : color }),
    ),
  );
  highlights.push({
    kind: 'button',
    id: 'highlight-none',
    label: t('format.highlightNone'),
    face: { color: null },
    run: () => editor.formatText({ highlight: null }),
  });
  return joinGroups([sizes, marks, highlights]);
}
