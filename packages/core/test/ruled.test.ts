import { describe, expect, test } from 'vitest';
import { createDocumentStore, type Document, type Sheet, type TextElement } from '../src';
import { layoutRichText } from '../src/richtext/layout';
import { moveOnRules } from '../src/ruled/gesture';
import { firstBaseline, ruledMove, ruledSpot } from '../src/ruled/placement';
import {
  LINED_MARGIN,
  linedRules,
  MARGIN_INSET,
  nearestRule,
  ruleBelow,
  ruledAreaAt,
  sheetRules,
} from '../src/ruled/rules';
import { rulesPerLine } from '../src/ruled/spacing';
import { keepOnRules } from '../src/ruled/sync';
import type { Frozen } from '../src/store';
import { blockLayout } from '../src/text/blocks';
import { addTextBlock } from '../src/text/commands';
import { style } from './fixtures';

const sheet = (template: Sheet['paper']['template'], x = 1000, y = 0): Sheet => ({
  id: `sh_${template}`,
  name: template,
  x,
  y,
  width: 794,
  height: 1123,
  paper: { color: '#fffdf9', template, spacing: 32, lineColor: '#d6e0ef' },
  order: 0,
});

const doc = (sheets: Sheet[], canvas: Document['canvas']['template'] = 'blank'): Document => ({
  schemaVersion: 2,
  id: 'doc_ruled',
  title: 'Ruled',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: canvas },
  sheets,
  elements: [],
  assets: {},
});

describe('line spacing on rules', () => {
  test('a line takes the rules closest to 1.3 × its size: S, M and L one 32 px rule, XL two', () => {
    expect(rulesPerLine(18, 32)).toBe(1);
    expect(rulesPerLine(24, 32)).toBe(1);
    expect(rulesPerLine(32, 32)).toBe(1);
    expect(rulesPerLine(44, 32)).toBe(2);
  });

  test('never tighter than 0.95 × the size, and at least one rule', () => {
    // 1.3 × 30 / 40 rounds to 1 rule of 40 px, which is roomy enough.
    expect(rulesPerLine(30, 40)).toBe(1);
    // 1.3 × 20 / 30 rounds to 1, but 30 px is tighter than 0.95 × 40 = 38: two rules.
    expect(rulesPerLine(40, 30)).toBe(2);
    expect(rulesPerLine(10, 64)).toBe(1);
  });

  test('every line of ruled text, headings too, has its baseline on a rule', () => {
    const layout = layoutRichText('# Title\nfirst line\nsecond line', { ...style, ruled: 32 }, 300);
    expect(layout.lineHeight).toBe(32);
    const base = layout.lines[0]?.baseline as number;
    for (const line of layout.lines) {
      expect(line.height % 32).toBe(0);
      const offset = line.y + line.baseline - base;
      expect(Math.abs(offset / 32 - Math.round(offset / 32))).toBeLessThan(1e-9);
    }
    // The heading (44 px) takes two rules.
    expect(layout.lines[0]?.height).toBe(64);
  });

  test('without rules the layout is as before', () => {
    const plain = layoutRichText('a\nb', style, null);
    expect(plain.lines[1]?.y).toBeCloseTo(style.fontSize * style.lineHeight);
  });
});

describe('where the rules are', () => {
  test('Lined, Cornell, Daily and Weekly have rules; Blank, Grid, Dotted and Cover do not', () => {
    expect(linedRules(32, 794, 1123)).toMatchObject({ spacing: 32, first: 127.5, last: 1119.5 });
    for (const t of ['lined', 'cornell', 'daily', 'weekly'] as const) {
      expect(sheetRules(sheet(t)).length).toBeGreaterThan(0);
    }
    for (const t of ['blank', 'grid', 'dot', 'cover'] as const) {
      expect(sheetRules(sheet(t))).toEqual([]);
    }
  });

  test('a sheet with rules, and a Lined canvas, are ruled areas; other paper is not', () => {
    const d = doc([sheet('lined'), sheet('grid', 2000), sheet('blank', 3000), sheet('dot', 4000)]);
    expect(ruledAreaAt(d, { x: 1100, y: 400 })).toMatchObject({
      sheetId: 'sh_lined',
      spacing: 32,
      top: 127.5,
      left: 1000 + LINED_MARGIN + MARGIN_INSET,
    });
    expect(ruledAreaAt(d, { x: 2100, y: 400 })).toBe(null);
    expect(ruledAreaAt(d, { x: 3100, y: 400 })).toBe(null);
    expect(ruledAreaAt(d, { x: 4100, y: 400 })).toBe(null);
    // The header band is free.
    expect(ruledAreaAt(d, { x: 1100, y: 10 })).toBe(null);
    // The bare canvas only with the Lined template.
    expect(ruledAreaAt(d, { x: 0, y: 0 })).toBe(null);
    expect(ruledAreaAt(doc([], 'lined'), { x: 0, y: 0 })).toMatchObject({
      spacing: 32,
      offset: 0.5,
    });
  });

  test('a click writes on the rule under it; a move snaps to the nearest', () => {
    const area = ruledAreaAt(doc([sheet('lined')]), { x: 1100, y: 400 });
    if (!area) throw new Error('no area');
    expect(ruleBelow(area, 400)).toBe(415.5);
    // Just below a rule (less than 15 % of a rule) still writes on it.
    expect(ruleBelow(area, 417)).toBe(415.5);
    expect(nearestRule(area, 395)).toBe(383.5);
    expect(nearestRule(area, 0)).toBe(127.5);
  });

  test('writing near or left of the margin starts at the margin', () => {
    const d = doc([sheet('lined')]);
    expect(ruledSpot(d, { x: 1020, y: 400 })?.x).toBe(1082);
    expect(ruledSpot(d, { x: 1120, y: 400 })?.x).toBe(1082);
    expect(ruledSpot(d, { x: 1300, y: 400 })?.x).toBe(1300);
  });
});

describe('text on the rules', () => {
  const place = (d: Document, p: { x: number; y: number }) => {
    const store = createDocumentStore(d, { normalize: keepOnRules });
    const spot = ruledSpot(store.document, p);
    let id = '';
    store.change((draft) => {
      id = addTextBlock(
        draft,
        {
          point: p,
          ruled: spot ? { x: spot.x, rule: spot.rule, spacing: spot.spacing } : undefined,
        },
        { style: { ...style } },
      );
    });
    const el = () => store.document.elements.find((e) => e.id === id) as Frozen<TextElement>;
    return { store, el, rule: spot?.rule };
  };

  test('a new text box on a Lined page has its first baseline on the rule', () => {
    const { el, rule } = place(doc([sheet('lined')]), { x: 1300, y: 400 });
    const text = el();
    expect(text.style.ruled).toBe(32);
    expect(1000 + text.x).toBe(1300);
    expect(text.y + blockLayout(text).baseline).toBeCloseTo(rule as number);
    expect(firstBaseline(text.style, 32)).toBeCloseTo(blockLayout(text).baseline);
  });

  test('a bigger size keeps the first baseline on its rule', () => {
    const { store, el, rule } = place(doc([sheet('lined')]), { x: 1300, y: 400 });
    store.change((draft) => {
      draft.updateElement(el().id, (e) => {
        if (e.type === 'text') e.style.fontSize = 44;
      });
    });
    expect(el().y + blockLayout(el()).baseline).toBeCloseTo(rule as number);
  });

  // Two rules up and down again: 8.1 - 32 + 32 is not 8.1 to the last digit.
  test('a size changed there and back in one gesture leaves no undo step', () => {
    const text = { id: 't', type: 'text', parentId: null, x: 100, y: 8.1, rotation: 0, z: 0 };
    const store = createDocumentStore(
      {
        ...doc([], 'lined'),
        elements: [
          {
            ...{ ...text, type: 'text', locked: false, text: 'Hello', width: 100, autoWidth: true },
            style: { ...style, fontSize: 24, ruled: 32 },
          },
        ],
      },
      { normalize: keepOnRules },
    );
    const resize = (size: number) =>
      store.change(
        (draft) => {
          draft.updateElement('t', (e) => {
            if (e.type === 'text') e.style.fontSize = size;
          });
        },
        { key: 'size' },
      );
    resize(44);
    expect(store.document.elements[0]?.y).toBeCloseTo(8.1 - 32);
    resize(24);
    expect(store.document.elements[0]?.y).toBe(8.1);
    expect(store.canUndo).toBe(false);
  });

  test('text lets go of the rules when its page becomes Grid', () => {
    const { store, el } = place(doc([sheet('lined')]), { x: 1300, y: 400 });
    store.change((draft) => {
      draft.updateSheet('sh_lined', (s) => {
        s.paper.template = 'grid';
      });
    });
    expect(el().style.ruled).toBeUndefined();
  });

  test('a moved text box lands on the nearest rule; off the rules or with Alt it moves freely', () => {
    const d = doc([sheet('lined'), sheet('grid', 2000)]);
    const { store, el } = place(d, { x: 1300, y: 400 });
    const text = el();
    const move = ruledMove(store.document, text, 0, 10);
    expect(move?.ruled).toBe(32);
    expect(move?.dy).toBe(0);
    const far = ruledMove(store.document, text, 0, 25);
    expect(far?.dy).toBeCloseTo(32);
    // Onto the Grid page: no rules there.
    expect(ruledMove(store.document, text, 1000, 0)).toMatchObject({ ruled: null, dy: 0 });
    // With Alt: no snap, and its rules are dropped.
    const free = moveOnRules(store.document, [text], 0, 10, true);
    expect(free?.dy).toBeUndefined();
    const copy = structuredClone(text) as TextElement;
    free?.edit?.(copy);
    expect(copy.style.ruled).toBeUndefined();
    // Several blocks move as usual.
    expect(moveOnRules(store.document, [text, text], 0, 10, false)).toBe(null);
  });

  test('on a Grid page a click places text freely', () => {
    const { el, rule } = place(doc([sheet('grid')]), { x: 1300, y: 400 });
    expect(rule).toBeUndefined();
    expect(el().style.ruled).toBeUndefined();
  });
});
