// Typing a label into a rectangle, ellipse or diamond, through the text blocks' editor
// (text/editing.ts): where the textarea goes, which ink it shows, and how the words are stored.
// The shape grows downwards when its words no longer fit, and an emptied label is removed.

import type { Element } from '../model';
import type { Frozen } from '../store';
import type { EditTarget } from '../text/edit-target';
import { fitLabel, newLabel, type ShapeDefaults } from './commands';
import { type BoxShape, isBoxShape } from './geometry';
import { DEFAULT_LABEL_STYLE, labelLayout, labelStyle } from './label';

export const shapeLabelTarget: EditTarget = {
  accepts: (el) => isBoxShape(el),
  read(el) {
    const text = el.type === 'shape' ? (el.label?.text ?? '') : '';
    return { text, plain: text };
  },
  write(el, value) {
    if (el.type !== 'shape' || !el.label) return;
    el.label.text = value;
    fitLabel(el);
  },
  frame(el, value) {
    const shape = el as BoxShape;
    const style = shape.label?.style ?? DEFAULT_LABEL_STYLE;
    const { box } = labelLayout(shape, value, style);
    return { x: box.x, y: box.y, width: box.width, style, wrap: true };
  },
  ink(el, palette) {
    const shape = el as BoxShape;
    const { color } = labelStyle(shape, shape.label?.style ?? DEFAULT_LABEL_STYLE, palette);
    return color === 'auto' ? null : color;
  },
  end(el: Frozen<Element>) {
    if (el.type !== 'shape' || !el.label || el.label.text.trim()) return null;
    return (edit) => {
      if (edit.type === 'shape') delete edit.label;
    };
  },
};

/**
 * For a rectangle, ellipse or diamond without a label: what gives it one, in the style new labels
 * have (`style`), with the first keystroke, so opening the edit and leaving it changes nothing.
 * Undefined for any other block.
 */
export function labelOnFirstKey(
  el: Frozen<Element>,
  style: ShapeDefaults,
): ((draft: Element) => void) | undefined {
  if (!isBoxShape(el) || el.label) return undefined;
  return (draft) => {
    if (draft.type === 'shape' && !draft.label) draft.label = newLabel(draft, style);
  };
}
