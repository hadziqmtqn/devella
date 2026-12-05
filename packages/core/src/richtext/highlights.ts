// The five highlighter colours for words in text boxes and sticky notes (the prototype's markers).
// Yellow is written `==…==` in Markdown, the others `<mark style="background:#hex">…</mark>`.

/** The yellow highlighter, the one written `==…==`. */
export const HIGHLIGHT_YELLOW = '#ffe27a';

/** The five highlighter colours, by name, in the order the UI shows them. */
export const HIGHLIGHTS: Readonly<
  Record<'yellow' | 'pink' | 'green' | 'purple' | 'orange', string>
> = Object.freeze({
  yellow: HIGHLIGHT_YELLOW,
  pink: '#ffc2d4',
  green: '#bfeedd',
  purple: '#d6ccff',
  orange: '#ffd0ad',
});

/** Link ink (on dark canvases a lighter tone of it). */
export const LINK_INK = '#2f6fd6';
/** A ticked checklist box. */
export const CHECK_INK = '#2f8a72';
