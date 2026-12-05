import { describe, expect, test } from 'vitest';
import {
  createEmptyDocument,
  createTranslator,
  type Document,
  renderSheetThumbnail,
  type Sheet,
  toSvgString,
} from '../src';
import { NAV_SHORTCUTS, navAction } from '../src/shortcuts/navigation';
import { dropIndex } from '../src/ui/pages-panel/drag';
import { sizeLabel } from '../src/ui/pages-panel/page-list';
import { textBox } from './fixtures';

const t = createTranslator();

function sheet(change: Partial<Sheet> = {}): Sheet {
  return {
    id: 'p',
    name: 'Page 1',
    x: 0,
    y: 0,
    width: 794,
    height: 1123,
    paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
    order: 0,
    ...change,
  };
}

const key = (
  k: string,
  mods: Partial<Record<'ctrl' | 'meta' | 'shift' | 'alt', boolean>> = {},
) => ({
  key: k,
  ctrlKey: !!mods.ctrl,
  metaKey: !!mods.meta,
  shiftKey: !!mods.shift,
  altKey: !!mods.alt,
});

describe('find shortcut', () => {
  test('Ctrl/Cmd + F, and nothing else', () => {
    expect(NAV_SHORTCUTS.find).toEqual({ key: 'F', mod: true });
    expect(navAction(key('f', { ctrl: true }))).toBe('find');
    expect(navAction(key('F', { meta: true }))).toBe('find');
    expect(navAction(key('f'))).toBeUndefined();
    expect(navAction(key('f', { ctrl: true, shift: true }))).toBeUndefined();
    expect(navAction(key('g', { ctrl: true }))).toBeUndefined();
  });
});

describe('page rows', () => {
  test('size and orientation', () => {
    expect(sizeLabel(sheet({ size: 'a4', orientation: 'portrait' }), t)).toBe('A4 · Portrait');
    expect(sizeLabel(sheet({ width: 1056, height: 816 }), t)).toBe('Letter · Landscape');
    expect(sizeLabel(sheet({ size: 'square' }), t)).toBe('Square');
    expect(sizeLabel(sheet({ width: 500, height: 300 }), t)).toBe('Custom · Landscape');
  });

  test('where a dragged row lands', () => {
    const boxes = [0, 1, 2, 3].map((i) => ({ top: i * 70, bottom: i * 70 + 70 }));
    // Row 0 dropped on the lower half of row 2: after it, index 2 once row 0 is out.
    expect(dropIndex(0, boxes, 2 * 70 + 50)).toEqual({ index: 2, target: 2, side: 'after' });
    // Row 3 dropped on the upper half of row 1: before it.
    expect(dropIndex(3, boxes, 70 + 10)).toEqual({ index: 1, target: 1, side: 'before' });
    // Above the list: first; below it: last.
    expect(dropIndex(2, boxes, -40).index).toBe(0);
    expect(dropIndex(0, boxes, 900).index).toBe(3);
  });
});

describe('thumbnails', () => {
  test('a page and its blocks, with the page at 0, 0 and a view box of its size', () => {
    const doc: Document = {
      ...createEmptyDocument('Thumbs'),
      sheets: [sheet({ x: 5000, y: 300 })],
      elements: [{ ...textBox('t', 40, 40, 'Hello'), parentId: 'p' }, textBox('l', 0, 0, 'Loose')],
    };
    const svg = toSvgString(renderSheetThumbnail(doc, 'p', { idPrefix: 'th' }) ?? '');
    expect(svg).toContain('viewBox="0 0 794 1123"');
    expect(svg).toContain('translate(0 0)');
    expect(svg).toContain('data-id="t"');
    expect(svg).not.toContain('data-id="l"');
    expect(renderSheetThumbnail(doc, 'nope', { idPrefix: 'th' })).toBeNull();
  });

  test('a cover is filled with its cloth colour', () => {
    const cover = sheet({
      paper: { color: '#fffdf9', template: 'cover', spacing: 24, lineColor: '#e2e5ee' },
      cover: { color: '#2f4a6d', pattern: 'linen' },
    });
    const doc: Document = { ...createEmptyDocument('Cover'), sheets: [cover] };
    expect(toSvgString(renderSheetThumbnail(doc, 'p', { idPrefix: 'th' }) ?? '')).toContain(
      'fill="#2f4a6d"',
    );
  });
});
