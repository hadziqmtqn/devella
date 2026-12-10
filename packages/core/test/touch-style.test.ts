import { describe, expect, test } from 'vitest';
import { createEditor } from '../src';
import { TOUCH_STYLE } from '../src/ui/touch';
import { fakeContainer } from './fake-dom';

describe('touch targets (#152)', () => {
  test('44 px controls and 54 px bars, only for a coarse pointer', () => {
    expect(TOUCH_STYLE.trim().startsWith('@media (pointer: coarse) {')).toBe(true);
    expect(TOUCH_STYLE).toContain('.devella-tool { width: 44px; height: 44px; }');
    expect(TOUCH_STYLE).toContain('.devella-toolbar { height: 54px; }');
  });

  test('come after every other UI style, so they win', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container);
    const style = root
      .descendants()
      .find(
        (el) => el.tagName.toLowerCase() === 'style' && el.textContent?.includes('devella-toolbar'),
      );
    const css = style?.textContent ?? '';
    expect(css.endsWith(TOUCH_STYLE)).toBe(true);
    editor.destroy();
  });
});
