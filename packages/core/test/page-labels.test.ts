// Page names above the pages (#172): moveSheet (free layout, one undo step per gesture, blocks
// move with the page), and the names: one per page, following renames and removals; a press shows
// the page's settings and marks it; a double click renames.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor, createEmptyDocument } from '../src';
import { type FakeElement, fakeContainer } from './fake-dom';
import { rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const classOf = (el: FakeElement) => (el as unknown as { className?: string }).className ?? '';

function mount() {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, {
    document: { ...createEmptyDocument('P'), id: 'doc_labels' },
  });
  const first = editor.addSheet({ name: 'Weekly journal' });
  const second = editor.addSheet();
  vi.advanceTimersByTime(300);
  const labels = () => root.descendants().filter((el) => classOf(el) === 'devella-page-label');
  const label = (sheet: string) => labels().find((el) => el.getAttribute('data-sheet') === sheet);
  return { editor, root, first, second, labels, label };
}

const event = (type: string, extra: Record<string, unknown> = {}) => ({
  type,
  button: 0,
  isPrimary: true,
  pointerId: 1,
  clientX: 0,
  clientY: 0,
  preventDefault() {},
  stopPropagation() {},
  ...extra,
});

describe('moveSheet', () => {
  test('moves the page, and the blocks on it with it, as one undo step per gesture', () => {
    const { editor, first } = mount();
    const on = { ...rect('a', 10, 10), parentId: first };
    editor.load({ ...editor.getDocument(), elements: [on] });
    const from = editor.getDocument().sheets.find((s) => s.id === first);
    expect(editor.moveSheet(first, { x: 300, y: 40 }, { gesture: 'g1' })).toBe(true);
    expect(editor.moveSheet(first, { x: 320, y: 60 }, { gesture: 'g1' })).toBe(true);
    const moved = editor.getDocument().sheets.find((s) => s.id === first);
    expect([moved?.x, moved?.y]).toEqual([320, 60]);
    // Blocks are placed relative to their page, so they kept their place on it.
    expect(editor.getDocument().elements[0]).toMatchObject({ x: 10, y: 10, parentId: first });
    expect(editor.moveSheet(first, { x: 320, y: 60 })).toBe(false);
    editor.undo();
    const back = editor.getDocument().sheets.find((s) => s.id === first);
    expect([back?.x, back?.y]).toEqual([from?.x, from?.y]);
  });

  test('does nothing in notebook layout', () => {
    const { editor, first } = mount();
    editor.setLayoutMode('notebook');
    expect(editor.moveSheet(first, { x: 500, y: 500 })).toBe(false);
  });
});

describe('page names', () => {
  test('one per page, following renames and removals', () => {
    const { editor, first, second, labels, label } = mount();
    expect(labels().map((el) => el.textContent)).toEqual(['Weekly journal', 'Page 2']);
    expect(label(first)?.getAttribute('aria-label')).toBe('Weekly journal. Page settings');
    editor.renameSheet(second, 'Habits');
    vi.advanceTimersByTime(300);
    expect(label(second)?.textContent).toBe('Habits');
    editor.removeSheet(second);
    vi.advanceTimersByTime(300);
    expect(labels()).toHaveLength(1);
  });

  test('a drag past 3 px moves the page, one undo step, and keeps the selection', () => {
    const { editor, first, label } = mount();
    editor.load({ ...editor.getDocument(), elements: [rect('a', 2000, 2000)] });
    editor.setSelection(['a']);
    vi.advanceTimersByTime(300);
    const name = label(first) as FakeElement;
    name.dispatch(event('pointerdown'));
    expect(editor.getSelection()).toEqual(['a']);
    const before = editor.getDocument().sheets.find((s) => s.id === first);
    const zoom = editor.getViewport().zoom;
    name.dispatch(event('pointermove', { clientX: 1, clientY: 1 }));
    expect(editor.getDocument().sheets.find((s) => s.id === first)?.x).toBe(before?.x);
    name.dispatch(event('pointermove', { clientX: 40, clientY: 20 }));
    name.dispatch(event('pointermove', { clientX: 80, clientY: 40 }));
    name.dispatch(event('pointerup', { clientX: 80, clientY: 40 }));
    expect(editor.getSelection()).toEqual(['a']);
    const after = editor.getDocument().sheets.find((s) => s.id === first);
    expect(after?.x).toBeCloseTo((before?.x ?? 0) + 80 / zoom);
    expect(after?.y).toBeCloseTo((before?.y ?? 0) + 40 / zoom);
    editor.undo();
    expect(editor.getDocument().sheets.find((s) => s.id === first)?.x).toBe(before?.x);
  });

  test('a tap clears the selection (and shows the page: e2e/page-labels.spec.ts)', () => {
    const { editor, first, label } = mount();
    editor.load({ ...editor.getDocument(), elements: [rect('a', 2000, 2000)] });
    editor.setSelection(['a']);
    vi.advanceTimersByTime(300);
    const name = label(first) as FakeElement;
    name.dispatch(event('pointerdown'));
    name.dispatch(event('pointerup'));
    expect(editor.getSelection()).toEqual([]);
  });

  test('a double click renames: Enter saves, Esc keeps the name', () => {
    const { editor, first, root, label } = mount();
    const field = () => root.descendants().find((el) => classOf(el) === 'devella-page-label-field');
    label(first)?.dispatch(event('dblclick'));
    const input = field() as unknown as FakeElement & { value: string };
    expect(input.value).toBe('Weekly journal');
    input.value = 'Week 49';
    input.dispatch(event('keydown', { key: 'Enter', isComposing: false }));
    expect(editor.getDocument().sheets.find((s) => s.id === first)?.name).toBe('Week 49');
    expect(field()).toBeUndefined();
    label(first)?.dispatch(event('dblclick'));
    const again = field() as unknown as FakeElement & { value: string };
    again.value = 'Nope';
    again.dispatch(event('keydown', { key: 'Escape', isComposing: false }));
    expect(editor.getDocument().sheets.find((s) => s.id === first)?.name).toBe('Week 49');
  });
});
