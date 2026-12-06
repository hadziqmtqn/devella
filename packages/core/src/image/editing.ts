// Typing a picture's caption, through the text blocks' editor (text/editing.ts): the textarea sits
// under the picture, as wide as it, and the words are stored as plain text. The first keystroke
// gives a picture without a caption one; a caption left empty is taken away again.

import type { Element } from '../model';
import type { Frozen } from '../store';
import type { EditTarget } from '../text/edit-target';
import { newCaptionStyle } from './commands';
import { captionLayout, DEFAULT_CAPTION_STYLE } from './layout';

export const imageCaptionTarget: EditTarget = {
  accepts: (el) => el.type === 'image',
  read(el) {
    const text = el.type === 'image' ? (el.caption?.text ?? '') : '';
    return { text, plain: text };
  },
  write(el, value) {
    if (el.type === 'image' && el.caption) el.caption.text = value;
  },
  frame(el, value) {
    const image = el as Frozen<Extract<Element, { type: 'image' }>>;
    const style = image.caption?.style ?? DEFAULT_CAPTION_STYLE;
    const { box } = captionLayout(image, value, style);
    return { x: box.x, y: box.y, width: box.width, style, wrap: true };
  },
  ink(el, palette) {
    const color = (el.type === 'image' && el.caption?.style.color) || 'auto';
    return color === 'auto' ? null : palette.ink(color);
  },
  end(el) {
    if (el.type !== 'image' || !el.caption || el.caption.text.trim()) return null;
    return (edit) => {
      if (edit.type === 'image') delete edit.caption;
    };
  },
  label: (t) => t('image.caption'),
};

/**
 * For a picture without a caption: what gives it one, in the style new captions have, with the
 * first keystroke, so opening the edit and leaving it changes nothing. Undefined otherwise.
 */
export function captionOnFirstKey(el: Frozen<Element>): ((draft: Element) => void) | undefined {
  if (el.type !== 'image' || el.caption) return undefined;
  return (draft) => {
    if (draft.type === 'image' && !draft.caption) {
      draft.caption = { text: '', style: newCaptionStyle() };
    }
  };
}
