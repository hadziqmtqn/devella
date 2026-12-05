// The colours the built-in UI offers in one tap (the prototype's lists). Any other colour can still
// be set through the API or a colour picker. Sticky note and to-do card colours live with their
// blocks (NOTE_COLORS, TODO_COLORS) and highlighter colours with rich text (HIGHLIGHTS).

/** Ink: text, outlines, lines and pen strokes. `auto` is dark on paper, light on a dark canvas. */
export const INK_SWATCHES: readonly string[] = Object.freeze([
  'auto',
  '#e5484d',
  '#2f8a72',
  '#3b7fc4',
  '#c4861a',
  '#e8590c',
]);

/** The name of each ink swatch but `auto`, as in the spec; its label is the `color.ink.` key plus the name. */
export const INK_NAMES: Readonly<Record<string, string>> = Object.freeze({
  '#e5484d': 'red',
  '#2f8a72': 'green',
  '#3b7fc4': 'blue',
  '#c4861a': 'amber',
  '#e8590c': 'orange',
});

/** Shape fills; null is no fill. */
export const FILL_SWATCHES: readonly (string | null)[] = Object.freeze([
  null,
  '#fde4ec',
  '#d5f1e7',
  '#dcecfb',
  '#fff2b8',
  '#ffe0cc',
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
