// The brand bar top-left (#166): the Pages button, the Devella wordmark and the document's title,
// following the title; `ui.brand` and `ui.pages` leave their parts out.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor, createEmptyDocument, type UiOptions } from '../src';
import { type FakeElement, fakeContainer } from './fake-dom';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const classOf = (el: FakeElement) => (el as unknown as { className?: string }).className ?? '';
const key = (name: string) => ({
  type: 'keydown',
  key: name,
  preventDefault() {},
  stopPropagation() {},
});
const hidden = (el: FakeElement) => (el as unknown as { hidden?: boolean }).hidden === true;

function mount(ui: UiOptions = {}, title = 'Trip notes') {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, {
    document: { ...createEmptyDocument(title), id: 'doc_brand' },
    ui,
  });
  const bar = root.descendants().find((el) => classOf(el) === 'devella-brand');
  const part = (name: string) => bar?.children.find((el) => classOf(el) === name);
  return { editor, bar, part };
}

describe('the brand bar', () => {
  test('the Pages button, then the wordmark and the title', () => {
    const { bar, part } = mount();
    expect(bar?.children.map(classOf)).toEqual([
      'devella-pages-toggle',
      'devella-brand-mark',
      'devella-brand-title',
    ]);
    expect(part('devella-brand-mark')?.textContent).toBe('Devella');
    expect(part('devella-brand-title')?.textContent).toBe('Trip notes');
  });

  test('the title follows the document, and hides when empty', () => {
    const { editor, part } = mount();
    const title = part('devella-brand-title') as FakeElement;
    editor.load({ ...editor.getDocument(), title: 'Week 3' });
    // `change` comes once the document settles.
    vi.advanceTimersByTime(300);
    expect(title.textContent).toBe('Week 3');
    editor.load({ ...editor.getDocument(), title: '  ' });
    vi.advanceTimersByTime(300);
    expect(hidden(title)).toBe(true);
  });

  test('ui.brand and ui.pages leave their parts out', () => {
    expect(mount({ brand: false }).bar?.children.map(classOf)).toEqual(['devella-pages-toggle']);
    expect(mount({ pages: false }).bar?.children.map(classOf)).toEqual([
      'devella-brand-mark',
      'devella-brand-title',
    ]);
    expect(mount({ brand: false, pages: false }).bar).toBeUndefined();
  });

  test('setTitle renames the document in one undo step; empty or the same changes nothing', () => {
    const { editor } = mount();
    expect(editor.setTitle('  Week 3  ')).toBe(true);
    expect(editor.getDocument().title).toBe('Week 3');
    expect(editor.setTitle('Week 3')).toBe(false);
    expect(editor.setTitle('   ')).toBe(false);
    expect(editor.setTitle('x'.repeat(500))).toBe(true);
    expect(editor.getDocument().title).toHaveLength(200);
    editor.undo();
    expect(editor.getDocument().title).toBe('Week 3');
  });

  test('a double-click on the title opens a field; Enter keeps the name, Esc the old one', () => {
    const { editor, bar, part } = mount();
    const title = part('devella-brand-title') as FakeElement;
    title.dispatch({ type: 'dblclick' });
    const field = () => bar?.children.find((el) => classOf(el) === 'devella-brand-field');
    const input = field() as unknown as { value: string } & FakeElement;
    expect(input.value).toBe('Trip notes');
    expect(hidden(title)).toBe(true);
    input.value = 'Road trip';
    input.dispatch(key('Enter'));
    expect(editor.getDocument().title).toBe('Road trip');
    expect(field()).toBeUndefined();

    title.dispatch({ type: 'dblclick' });
    const again = field() as unknown as { value: string } & FakeElement;
    again.value = 'Nope';
    again.dispatch(key('Escape'));
    expect(editor.getDocument().title).toBe('Road trip');
    expect(hidden(title)).toBe(false);
  });

  test('Enter, F2 and a press without a pointer open the field too; one click does not', () => {
    const { bar, part } = mount();
    const title = part('devella-brand-title') as FakeElement;
    const field = () => bar?.children.find((el) => classOf(el) === 'devella-brand-field');
    title.dispatch({ type: 'click', detail: 1 });
    expect(field()).toBeUndefined();
    // Nor does Space after it, until the focus comes back from elsewhere.
    title.dispatch({ type: 'click', detail: 0 });
    expect(field()).toBeUndefined();
    title.dispatch({ type: 'focus' });
    // Space on a button, or a screen reader, makes a click without a count.
    for (const event of [key('Enter'), key('F2'), { type: 'click', detail: 0 }]) {
      title.dispatch(event);
      expect(field()).toBeDefined();
      field()?.dispatch(key('Escape'));
      expect(field()).toBeUndefined();
    }
  });
});
