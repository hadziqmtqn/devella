// Typing a line's or arrow's label, through the text blocks' editor (text/editing.ts): the
// textarea sits centred on the middle of the path, 220 px wide as the label wraps, and the words
// are stored as plain text. A label left empty is removed.

import type { Element } from '../model';
import { isLine } from '../model/geometry';
import type { Frozen } from '../store';
import type { EditTarget } from '../text/edit-target';
import { type LineDefaults, newLineLabel } from './commands';
import { DEFAULT_LINE_LABEL_STYLE, LINE_LABEL_MAX, lineLabelLayout, lineLabelStyle } from './label';

export const lineLabelTarget: EditTarget = {
  accepts: (el) => isLine(el),
  read(el) {
    const text = el.type === 'shape' ? (el.label?.text ?? '') : '';
    return { text, plain: text };
  },
  write(el, value) {
    if (el.type === 'shape' && el.label) el.label.text = value;
  },
  frame(el, value) {
    const line = el as Frozen<Extract<Element, { type: 'shape' }>>;
    const style = line.label?.style ?? DEFAULT_LINE_LABEL_STYLE;
    const { box } = lineLabelLayout(line, value, style);
    const middle = box.x + box.width / 2;
    return { x: middle - LINE_LABEL_MAX / 2, y: box.y, width: LINE_LABEL_MAX, style, wrap: true };
  },
  ink(el, palette) {
    const style = (el.type === 'shape' && el.label?.style) || DEFAULT_LINE_LABEL_STYLE;
    const { color } = lineLabelStyle(style, palette);
    return color === 'auto' ? null : color;
  },
  end(el) {
    if (el.type !== 'shape' || !el.label || el.label.text.trim()) return null;
    return (edit) => {
      if (edit.type === 'shape') delete edit.label;
    };
  },
  label: (t) => t('line.label'),
};

/**
 * For a line or arrow without a label: what gives it one, in the style new labels have, with the
 * first keystroke, so opening the edit and leaving it changes nothing. Undefined for anything else.
 */
export function lineLabelOnFirstKey(
  el: Frozen<Element>,
  defaults: LineDefaults,
): ((draft: Element) => void) | undefined {
  if (!isLine(el) || el.label) return undefined;
  return (draft) => {
    if (draft.type === 'shape' && !draft.label) draft.label = newLineLabel(draft, defaults);
  };
}
