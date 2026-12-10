// The colours the built-in UI offers in one tap (the prototype's lists). Any other colour can still
// be set through the API or a colour picker. Sticky note and to-do card colours live with their
// blocks (NOTE_COLORS, TODO_COLORS) and highlighter colours with rich text (HIGHLIGHTS).

/**
 * Ink: text, outlines, lines and pen strokes. `auto` is dark on paper, light on a dark canvas. Soft
 * tones; documents keep the hex they stored, so changing this list never recolours them.
 */
export const INK_SWATCHES: readonly string[] = Object.freeze([
  'auto',
  '#f0666b',
  '#4cb48f',
  '#5a9de6',
  '#e8a93a',
  '#f2803d',
  '#9a86f2',
]);

/** The name of each ink swatch but `auto`, as in the spec; its label is the `color.ink.` key plus the name. */
export const INK_NAMES: Readonly<Record<string, string>> = Object.freeze({
  '#f0666b': 'red',
  '#4cb48f': 'green',
  '#5a9de6': 'blue',
  '#e8a93a': 'amber',
  '#f2803d': 'orange',
  '#9a86f2': 'purple',
});

/** Shape fills; null is no fill. Each lines up under the ink in the same column. */
export const FILL_SWATCHES: readonly (string | null)[] = Object.freeze([
  null,
  '#fde4ec',
  '#d5f1e7',
  '#dcecfb',
  '#fff2b8',
  '#ffe0cc',
  '#e8e2ff',
]);

/** Washi tape. */
export const TAPE_SWATCHES: readonly string[] = Object.freeze([
  '#f4b6c6',
  '#b5e3cc',
  '#ffe08a',
  '#b7d3f4',
  '#d7c9f4',
  '#f6c7a1',
  '#d9cfbf',
]);
