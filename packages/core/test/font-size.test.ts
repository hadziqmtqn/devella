// The free text size (#131): the UI's clamping, rounding and steps; the public `gesture` option
// that makes one slider drag one undo step; and ruled text keeping its baseline through a drag.

import { describe, expect, test } from 'vitest';
import {
  createDocumentStore,
  createEditor,
  createTranslator,
  type Document,
  type Element,
  type Sheet,
  type TextElement,
} from '../src';
import { THICKNESS } from '../src/drawing/settings';
import { ruledSpot } from '../src/ruled/placement';
import { keepOnRules } from '../src/ruled/sync';
import type { Frozen } from '../src/store';
import { blockLayout } from '../src/text/blocks';
import { addTextBlock } from '../src/text/commands';
import { bubbleEntries } from '../src/ui/bubble/contents';
import {
  clampFontPx,
  FONT_PX_MAX,
  FONT_PX_MIN,
  FONT_PX_SLIDER_MAX,
  formatFontPx,
  sliderFontPx,
  stepFontPx,
} from '../src/ui/controls/font-px';
import { clampThickness, thicknessRange } from '../src/ui/controls/thickness-px';
import { fakeContainer } from './fake-dom';
import { line, rect, style, textBox } from './fixtures';

const t = createTranslator();

const doc = (elements: Element[], sheets: Sheet[] = []): Document => ({
  schemaVersion: 2,
  id: 'doc_size',
  title: 'Size',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets,
  elements,
  assets: {},
});

const editorWith = (document: Document) => {
  const { container } = fakeContainer();
  return createEditor(container, { document, toolbar: false });
};

describe('the size the UI takes', () => {
  test('8 to 200 px, rounded to a tenth', () => {
    expect([FONT_PX_MIN, FONT_PX_MAX, FONT_PX_SLIDER_MAX]).toEqual([8, 200, 120]);
    expect(clampFontPx(3)).toBe(8);
    expect(clampFontPx(500)).toBe(200);
    expect(clampFontPx(24.26)).toBe(24.3);
    expect(clampFontPx(24.04)).toBe(24);
    expect(clampFontPx(Number.NaN)).toBeNull();
    expect(clampFontPx(Number('abc'))).toBeNull();
  });

  test('− and + step by 1 below 40 px and by 2 from 40 up, within 8–200', () => {
    expect(stepFontPx(24, 1)).toBe(25);
    expect(stepFontPx(24, -1)).toBe(23);
    expect(stepFontPx(39, 1)).toBe(40);
    expect(stepFontPx(40, 1)).toBe(42);
    expect(stepFontPx(40, -1)).toBe(38);
    expect(stepFontPx(24.5, 1)).toBe(25.5);
    expect(stepFontPx(8, -1)).toBe(8);
    expect(stepFontPx(199, 1)).toBe(200);
  });

  test('the slider covers 8 to 120; the field shows at most one decimal', () => {
    expect(sliderFontPx(150)).toBe(120);
    expect(sliderFontPx(4)).toBe(8);
    expect(sliderFontPx(33)).toBe(33);
    expect(formatFontPx(24)).toBe('24');
    expect(formatFontPx(24.25)).toBe('24.3');
  });
});

describe('one gesture, one undo step (public API)', () => {
  test('setTextStyle: the same gesture joins, another gesture or none starts a new step', () => {
    const editor = editorWith(doc([textBox('t', 0, 0, 'hi')]));
    const size = () => (editor.getDocument().elements[0] as Frozen<TextElement>).style.fontSize;
    for (const fontSize of [22, 26, 31]) editor.setTextStyle({ fontSize }, ['t'], { gesture: 'a' });
    editor.setTextStyle({ fontSize: 40 }, ['t'], { gesture: 'b' });
    editor.setTextStyle({ fontSize: 50 }, ['t']);
    editor.setTextStyle({ fontSize: 60 }, ['t']);
    expect(size()).toBe(60);
    editor.undo();
    expect(size()).toBe(50);
    editor.undo();
    expect(size()).toBe(40);
    editor.undo();
    expect(size()).toBe(31);
    editor.undo();
    expect(size()).toBe(20);
  });

  test('an undo in between ends the gesture', () => {
    const editor = editorWith(doc([textBox('t', 0, 0, 'hi')]));
    const size = () => (editor.getDocument().elements[0] as Frozen<TextElement>).style.fontSize;
    editor.setTextStyle({ fontSize: 30 }, ['t'], { gesture: 'a' });
    editor.undo();
    editor.setTextStyle({ fontSize: 34 }, ['t'], { gesture: 'a' });
    editor.undo();
    expect(size()).toBe(20);
  });

  test('updateShapes and updateLines take a gesture for their label size', () => {
    const label = { text: 'yes', style: { ...style }, verticalAlign: 'middle' as const };
    const editor = editorWith(
      doc([
        { ...rect('r', 0, 0), label },
        { ...line('l', 0, 200, 100, 200), label },
      ]),
    );
    const labelSize = (i: number) => {
      const el = editor.getDocument().elements[i];
      return el?.type === 'shape' ? el.label?.style.fontSize : undefined;
    };
    for (const fontSize of [24, 28]) editor.updateShapes({ fontSize }, ['r'], { gesture: 's' });
    for (const fontSize of [30, 36]) editor.updateLines({ fontSize }, ['l'], { gesture: 'l' });
    expect([labelSize(0), labelSize(1)]).toEqual([28, 36]);
    editor.undo();
    expect([labelSize(0), labelSize(1)]).toEqual([28, 20]);
    editor.undo();
    expect([labelSize(0), labelSize(1)]).toEqual([20, 20]);
  });
});

describe('ruled text keeps its baseline', () => {
  const lined: Sheet = {
    id: 'sh_lined',
    name: 'Lined',
    x: 1000,
    y: 0,
    width: 794,
    height: 1123,
    paper: { color: '#fffdf9', template: 'lined', spacing: 32, lineColor: '#d6e0ef' },
    order: 0,
  };

  test('a slider drag through the bubble keeps the first baseline on its rule; one undo', () => {
    // A text box written on a rule, as the text tool places it.
    const store = createDocumentStore(doc([], [lined]), { normalize: keepOnRules });
    const point = { x: 1300, y: 400 };
    const spot = ruledSpot(store.document, point);
    let id = '';
    store.change((draft) => {
      id = addTextBlock(
        draft,
        { point, ruled: spot ? { x: spot.x, rule: spot.rule, spacing: spot.spacing } : undefined },
        { style: { ...style } },
      );
    });
    const rule = spot?.rule as number;
    const editor = editorWith(structuredClone(store.document) as Document);
    const text = () =>
      editor.getDocument().elements.find((e) => e.id === id) as Frozen<TextElement>;
    const before = text();
    expect(before.y + blockLayout(before).baseline).toBeCloseTo(rule);

    editor.setSelection([id]);
    const entries = bubbleEntries({ editor, t, ids: [id], elements: [text()] }, () => {});
    const size = entries.find((e) => e !== 'sep' && e.id === 'size');
    if (!size || size === 'sep' || size.kind !== 'size') throw new Error('no size control');
    for (const px of [30, 48, 72, 26]) {
      size.apply(px, 'ruled-drag');
      expect(text().style.fontSize).toBe(px);
      expect(text().y + blockLayout(text()).baseline).toBeCloseTo(rule);
    }
    editor.undo();
    expect(text()).toEqual(before);
  });
});

describe('thickness ranges (the pen, highlighter and tape px sliders)', () => {
  test('each tool keeps to its range and step, − and + move by 1', () => {
    expect(clampThickness('pen', 0)).toBe(1);
    expect(clampThickness('pen', 30)).toBe(24);
    expect(clampThickness('pen', 3.3)).toBe(3.5);
    expect(clampThickness('highlighter', 2)).toBe(4);
    expect(clampThickness('highlighter', 17.6)).toBe(18);
    expect(clampThickness('washi', 99)).toBe(60);
    expect(clampThickness('washi', Number.NaN)).toBe(null);
    const pen = thicknessRange('pen');
    expect([pen.min, pen.max, pen.sliderMax, pen.fallback]).toEqual([1, 24, 24, 3.5]);
    expect(pen.step(3.5, 1)).toBe(4.5);
    expect(pen.step(1, -1)).toBe(1);
    expect(thicknessRange('highlighter').step(18, -1)).toBe(17);
    expect(thicknessRange('washi').step(60, 1)).toBe(60);
    expect(THICKNESS.pen.quick).toEqual([1, 2, 3.5, 5, 8, 12]);
    expect(THICKNESS.highlighter.quick).toEqual([10, 14, 18, 26, 36, 48]);
    expect(THICKNESS.washi.quick).toEqual([18, 26, 36, 48]);
  });
});
