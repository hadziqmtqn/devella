// Plain words to and from the compact Markdown text boxes and sticky notes store (see
// richtext/markdown.ts for the format). To-do lists, shape labels and table cells are plain text:
// converting a to-do list to a note writes its words as escaped Markdown, and back reads them.

import { parseRichText, serializeRichText } from '../richtext/markdown';
import { blockText, listNumbers, paragraph } from '../richtext/model';

/** Plain text as compact Markdown that reads back as the same text. */
export function plainToMarkdown(plain: string): string {
  return serializeRichText(plain.split('\n').map((line) => paragraph(line)));
}

/**
 * The words of compact Markdown, a line per block: marks and heading markers dropped, list items
 * written with their marker (`• `, `1. `, `☐ `, `☑ `).
 */
export function markdownToPlain(markdown: string): string {
  const text = parseRichText(markdown);
  const numbers = listNumbers(text);
  return text
    .map((block, i) => {
      const words = blockText(block);
      switch (block.kind) {
        case 'bullet':
          return `• ${words}`;
        case 'number':
          return `${numbers[i]}. ${words}`;
        case 'check':
          return `${block.checked ? '☑' : '☐'} ${words}`;
        default:
          return words;
      }
    })
    .join('\n');
}
