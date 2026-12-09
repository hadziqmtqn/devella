// The Background swatches show a fill as the canvas draws it (#144): dark tones for shapes loose
// on a dark desk, the colours as chosen on paper and on a light desk.

import { describe, expect, test } from 'vitest';
import { DARK_CANVAS, type Element } from '../src';
import type { Editor } from '../src/api';
import type { Tone } from '../src/color';
import { shownFill } from '../src/ui/props/fill-shown';
import { rect, textBox } from './fixtures';

const editorOn = (color: string | null, theme: Tone) =>
  ({
    getDocument: () => ({ canvas: { color, template: 'grid' } }),
    getResolvedTheme: () => theme,
  }) as unknown as Editor;

const loose = (el: Element): Element => ({ ...el, parentId: null });
const onSheet = (el: Element): Element => ({ ...el, parentId: 'p1' });

describe('shownFill', () => {
  test('a loose shape on a dark desk: the dark tone the canvas draws', () => {
    for (const editor of [editorOn(null, 'dark'), editorOn('#1b1926', 'light')]) {
      const shown = shownFill(editor, [loose(rect('r', 0, 0))]);
      expect(shown('#fde4ec')).toBe(DARK_CANVAS.fill('#fde4ec'));
      expect(shown('#fde4ec')).toBe('#441d29');
      expect(shown(null)).toBeNull();
    }
  });

  test('on a light desk, on paper, or with no shape selected: as chosen', () => {
    const cases: [Editor, Element[]][] = [
      [editorOn(null, 'light'), [loose(rect('r', 0, 0))]],
      [editorOn('#ffffff', 'dark'), [loose(rect('r', 0, 0))]],
      [editorOn(null, 'dark'), [onSheet(rect('r', 0, 0))]],
      [editorOn(null, 'dark'), [loose(textBox('t', 0, 0, 'Hi'))]],
    ];
    for (const [editor, elements] of cases) {
      expect(shownFill(editor, elements)('#fde4ec')).toBe('#fde4ec');
    }
  });
});
