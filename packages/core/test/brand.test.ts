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
});
