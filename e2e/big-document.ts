import { readFileSync } from 'node:fs';

export const example = JSON.parse(
  readFileSync(new URL('../packages/core/test/fixtures/example-v2.json', import.meta.url), 'utf8'),
);

export const COLUMNS = 40;
export const SPACING = { x: 60, y: 160 };

/**
 * One tall page holding `count` elements in a grid (40 per row): text boxes (in natural
 * handwriting, as new text is), rectangles and ellipses, some of them turned. 2,000 elements make
 * a 2,400 × 8,000 px page.
 */
export function bigDocument(count = 2000) {
  const [text, shape] = example.elements;
  const rows = Math.ceil(count / COLUMNS);
  const elements = Array.from({ length: count }, (_, i) => {
    const x = (i % COLUMNS) * SPACING.x + 10;
    const y = Math.floor(i / COLUMNS) * SPACING.y + 10;
    const common = { id: `el_${i}`, parentId: 'sh_1', x, y, z: i, rotation: i % 7 === 0 ? 15 : 0 };
    if (i % 3 === 0) {
      const style = { ...text.style, natural: true };
      return { ...text, ...common, style, width: 50, text: `Note ${i}` };
    }
    return { ...shape, ...common, shape: i % 3 === 1 ? 'rect' : 'ellipse', width: 50, height: 120 };
  });
  return {
    ...example,
    id: 'doc_big',
    title: `${count} elements`,
    sheets: [{ ...example.sheets[0], width: COLUMNS * SPACING.x, height: rows * SPACING.y + 20 }],
    elements,
  };
}
