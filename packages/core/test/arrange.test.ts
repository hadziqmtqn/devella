// Align, distribute, group and ungroup: each one command, so one undo step.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { alignCount, createEditor, type Document, type Editor, type Element } from '../src';
import { fakeContainer } from './fake-dom';
import { line, rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[]): Document {
  return {
    schemaVersion: 2,
    id: 'doc_arrange',
    title: 'Arrange',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
}

function mount(elements: Element[]): Editor {
  const { container } = fakeContainer();
  return createEditor(container, { document: docWith(elements), toolbar: false });
}

const at = (ed: Editor, id: string) => {
  const el = ed.getDocument().elements.find((e) => e.id === id) as Element;
  return [el.x, el.y];
};

describe('alignElements', () => {
  // Widths 100, 60 and 40; heights 60, 30 and 90.
  const three = () =>
    mount([rect('a', 10, 0, 100, 60), rect('b', 200, 50, 60, 30), rect('c', 400, 120, 40, 90)]);

  test.each([
    ['left', [10, 0], [10, 50], [10, 120]],
    ['center', [175, 0], [195, 50], [205, 120]],
    ['right', [340, 0], [380, 50], [400, 120]],
    ['top', [10, 0], [200, 0], [400, 0]],
    ['middle', [10, 75], [200, 90], [400, 60]],
    ['bottom', [10, 150], [200, 180], [400, 120]],
  ] as const)('%s lines them up on the box around them all', (edge, a, b, c) => {
    const editor = three();
    expect(editor.alignElements(edge, ['a', 'b', 'c'])).toBe(true);
    expect([at(editor, 'a'), at(editor, 'b'), at(editor, 'c')]).toEqual([a, b, c]);
  });

  test('is one undo step, and uses the selection by default', () => {
    const editor = three();
    editor.setSelection(['a', 'b', 'c']);
    editor.alignElements('left');
    expect(at(editor, 'c')).toEqual([10, 120]);
    expect(editor.undo()).toBe(true);
    expect([at(editor, 'a'), at(editor, 'b'), at(editor, 'c')]).toEqual([
      [10, 0],
      [200, 50],
      [400, 120],
    ]);
    expect(editor.undo()).toBe(false);
  });

  test('needs two blocks; a group counts as one and moves as one', () => {
    const editor = mount([
      { ...rect('a', 0, 0), groupId: 'g' },
      { ...rect('b', 200, 0), groupId: 'g' },
      rect('c', 500, 100),
    ]);
    expect(editor.alignElements('left', ['a'])).toBe(false);
    expect(alignCount(editor.getDocument(), ['a', 'b'])).toBe(1);
    expect(editor.alignElements('right', ['a', 'c'])).toBe(true);
    // The group (0..300) and c (500..600): the group moves right by 300, keeping its shape.
    expect([at(editor, 'a'), at(editor, 'b'), at(editor, 'c')]).toEqual([
      [300, 0],
      [500, 0],
      [500, 100],
    ]);
  });

  test('locked blocks stay but count; attached lines follow their blocks', () => {
    const arrow = {
      ...line('l', 100, 30, 300, 30),
      startBinding: { elementId: 'a' },
      endBinding: { elementId: 'b' },
    };
    const editor = mount([{ ...rect('a', 0, 0), locked: true }, rect('b', 300, 100), arrow]);
    expect(alignCount(editor.getDocument(), ['a', 'b', 'l'])).toBe(2);
    editor.alignElements('top', ['a', 'b', 'l']);
    expect(at(editor, 'a')).toEqual([0, 0]);
    expect(at(editor, 'b')).toEqual([300, 0]);
    const l = editor.getDocument().elements.find((e) => e.id === 'l');
    expect(l?.type === 'shape' && l.startBinding?.elementId).toBe('a');
  });

  test('ignores unknown edges', () => {
    const editor = mount([rect('a', 0, 0), rect('b', 100, 100)]);
    expect(editor.alignElements('diagonal' as never, ['a', 'b'])).toBe(false);
  });
});

describe('distributeElements', () => {
  test('horizontally: the outer two stay and the gaps become equal', () => {
    const editor = mount([rect('a', 0, 0, 100), rect('b', 130, 40, 50), rect('c', 400, 0, 100)]);
    expect(editor.distributeElements('horizontal', ['c', 'a', 'b'])).toBe(true);
    // Span 0..500, widths 250: gaps of 125.
    expect([at(editor, 'a'), at(editor, 'b'), at(editor, 'c')]).toEqual([
      [0, 0],
      [225, 40],
      [400, 0],
    ]);
    editor.undo();
    expect(at(editor, 'b')).toEqual([130, 40]);
  });

  test('vertically, and centres when the blocks overlap too much for gaps', () => {
    const editor = mount([
      rect('a', 0, 0, 100, 60),
      rect('b', 0, 10, 100, 60),
      rect('c', 0, 40, 100, 60),
    ]);
    expect(editor.distributeElements('vertical', ['a', 'b', 'c'])).toBe(true);
    expect(at(editor, 'b')).toEqual([0, 20]);
  });

  test('needs three blocks', () => {
    const editor = mount([rect('a', 0, 0), rect('b', 300, 0)]);
    expect(editor.distributeElements('horizontal', ['a', 'b'])).toBe(false);
  });
});

describe('groupElements and ungroupElements', () => {
  test('group gives them one new group and selects it; one undo step', () => {
    const editor = mount([rect('a', 0, 0), rect('b', 200, 0), rect('c', 400, 0)]);
    const group = editor.groupElements(['a', 'b']);
    expect(group).toMatch(/^g_/);
    const ids = editor.getDocument().elements.map((el) => el.groupId);
    expect(ids).toEqual([group, group, undefined]);
    expect(editor.getSelection()).toEqual(['a', 'b']);
    editor.undo();
    expect(editor.getDocument().elements.every((el) => el.groupId === undefined)).toBe(true);
  });

  test('grouping a group with more makes one bigger group; one group is not grouped again', () => {
    const editor = mount([
      { ...rect('a', 0, 0), groupId: 'g1' },
      { ...rect('b', 200, 0), groupId: 'g1' },
      rect('c', 400, 0),
    ]);
    expect(editor.groupElements(['a'])).toBeNull();
    expect(editor.groupElements(['a', 'b'])).toBeNull();
    const group = editor.groupElements(['a', 'c']);
    expect(new Set(editor.getDocument().elements.map((el) => el.groupId))).toEqual(
      new Set([group]),
    );
  });

  test('ungroup frees the whole group', () => {
    const editor = mount([
      { ...rect('a', 0, 0), groupId: 'g1' },
      { ...rect('b', 200, 0), groupId: 'g1' },
      rect('c', 400, 0),
    ]);
    editor.setSelection(['a']);
    expect(editor.ungroupElements().sort()).toEqual(['a', 'b']);
    expect(editor.getDocument().elements.every((el) => el.groupId === undefined)).toBe(true);
    expect(editor.ungroupElements(['c'])).toEqual([]);
  });
});
