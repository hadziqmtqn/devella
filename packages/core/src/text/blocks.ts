// Text boxes and sticky notes: their laid-out text and their measured boxes. The boxes feed
// `localBox` (model/geometry.ts), so selection, hit tests, snapping and culling see the real size.

import type { Box } from '../model/geometry';
import type { Element, NoteElement, TextElement, TextStyle } from '../model/types';
import type { Frozen } from '../store/freeze';
import { layoutText, type TextLayout, textLayoutGeneration } from './layout';
import { markdownToPlain } from './markdown';

/** The six sticky note colours, pastels from the prototype. */
export const NOTE_COLORS: Readonly<Record<string, string>> = Object.freeze({
  pink: '#fde4ec',
  purple: '#e8e2ff',
  green: '#d5f1e7',
  yellow: '#fff2b8',
  orange: '#ffe0cc',
  blue: '#dcecfb',
});

/** Text style of new text boxes and notes: Patrick Hand at the M size, automatic ink. */
export const DEFAULT_TEXT_STYLE: Readonly<TextStyle> = Object.freeze({
  font: 'Patrick Hand',
  fontSize: 24,
  color: 'auto',
  align: 'left',
  lineHeight: 1.3,
});

/** Space between a note's edge and its text, px. */
export const NOTE_PADDING = 18;

type TextBlock = Frozen<TextElement> | Frozen<NoteElement>;

// The same frozen element always lays out the same way, until fonts load: then the generation
// moves on and it is measured again. (Moving a block makes a new element object; `layoutText`'s
// own cache, keyed by text, width and style, still has its lines.)
const byElement = new WeakMap<object, { generation: number; layout: TextLayout }>();

/** The block's text laid out: a text box at its width (or unbounded), a note inside its padding. */
export function blockLayout(el: TextBlock): TextLayout {
  const generation = textLayoutGeneration();
  const cached = byElement.get(el);
  if (cached?.generation === generation) return cached.layout;
  const width =
    el.type === 'note'
      ? Math.max(10, el.width - 2 * el.padding)
      : el.autoWidth
        ? null
        : Math.max(1, el.width);
  const layout = layoutText(markdownToPlain(el.text), el.style, width);
  // Only frozen elements: a draft copy can still change after it is measured.
  if (Object.isFrozen(el)) byElement.set(el, { generation, layout });
  return layout;
}

/**
 * A text box, before rotation: as wide as its text when `autoWidth` (at least 0.6 em, so an
 * empty one can be clicked), else its width; as tall as its lines (at least one).
 */
export function textBox(el: Frozen<TextElement>): Box {
  const layout = blockLayout(el);
  return {
    x: el.x,
    y: el.y,
    width: el.autoWidth ? Math.max(layout.width, el.style.fontSize * 0.6) : el.width,
    height: Math.max(layout.height, layout.lineHeight),
  };
}

/** A sticky note, before rotation: its width; its text plus padding, at least `minHeight`. */
export function noteBox(el: Frozen<NoteElement>): Box {
  const layout = blockLayout(el);
  return {
    x: el.x,
    y: el.y,
    width: el.width,
    height: Math.max(el.minHeight, layout.height + 2 * el.padding),
  };
}

/**
 * The laid-out size of text boxes and notes, for `loadDocument`'s `measure` option (v1 lines
 * attach to text by it). Null for other types.
 */
export function measureTextBlock(el: Element): { width: number; height: number } | null {
  const box =
    el.type === 'text'
      ? textBox(el as Frozen<TextElement>)
      : el.type === 'note'
        ? noteBox(el as Frozen<NoteElement>)
        : null;
  return box && { width: box.width, height: box.height };
}
