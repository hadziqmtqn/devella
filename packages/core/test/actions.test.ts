// The actions bar top-right (#168): Page, Export and the More menu; the shortcut list comes from
// the editor's registries; Clear all elements is one undo step.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor, createEmptyDocument, createTranslator, type UiOptions } from '../src';
import { shortcutGroups } from '../src/ui/actions/shortcut-list';
import { type FakeElement, fakeContainer } from './fake-dom';
import { rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const t = createTranslator();
const classOf = (el: FakeElement) => (el as unknown as { className?: string }).className ?? '';
const click = (el: FakeElement | undefined) =>
  el?.dispatch({ type: 'click', detail: 1, preventDefault() {} });

function mount(ui: UiOptions = {}) {
  const { container, root } = fakeContainer();
  const document = { ...createEmptyDocument('Plan'), id: 'doc_actions' };
  const editor = createEditor(container, {
    document: { ...document, elements: [rect('a', 0, 0), rect('b', 200, 0)] },
    ui,
  });
  const bar = root.descendants().find((el) => classOf(el) === 'devella-actions');
  const find = (attr: string, value: string) =>
    root.descendants().find((el) => el.getAttribute(attr) === value);
  return { editor, root, bar, find };
}

describe('the actions bar', () => {
  test('Page, Export, then More, in one bar', () => {
    const { bar } = mount();
    expect(bar?.children.map(classOf)).toEqual([
      'devella-action',
      'devella-export-button',
      'devella-action-more',
      'devella-more',
    ]);
  });

  test('ui options leave their buttons out', () => {
    expect(mount({ pages: false }).bar?.children.map(classOf)).not.toContain('devella-action');
    expect(mount({ export: false }).bar?.children.map(classOf)).not.toContain(
      'devella-export-button',
    );
    expect(mount({ more: false }).bar?.children.map(classOf)).not.toContain('devella-action-more');
  });

  test('Page adds a page', () => {
    const { editor, find } = mount();
    const before = editor.getDocument().sheets.length;
    click(find('data-action', 'page'));
    expect(editor.getDocument().sheets).toHaveLength(before + 1);
  });

  test('More → Clear all elements deletes every block in one undo step', () => {
    const { editor, root, find } = mount();
    const more = root.descendants().find((el) => classOf(el) === 'devella-action-more');
    click(more);
    expect(more?.getAttribute('aria-expanded')).toBe('true');
    click(find('data-more', 'clear'));
    expect(editor.getDocument().elements).toHaveLength(0);
    expect(more?.getAttribute('aria-expanded')).toBe('false');
    editor.undo();
    expect(editor.getDocument().elements.map((el) => el.id)).toEqual(['a', 'b']);
  });

  test('More lists Add page and Export (narrow screens only) over a rule, each with an icon (#187)', () => {
    const { editor, find, root } = mount();
    const pop = root.descendants().find((el) => classOf(el) === 'devella-more');
    const items = pop?.children ?? [];
    expect(items.map((el) => el.getAttribute('data-more') ?? el.tagName.toLowerCase())).toEqual([
      'page',
      'export',
      'hr',
      'shortcuts',
      'clear',
    ]);
    for (const item of items.filter((el) => el.getAttribute('data-more'))) {
      expect(item.children[0]?.tagName.toLowerCase()).toBe('svg');
    }
    // Not laid out here: the editor counts as wide, so the narrow-screen items are hidden.
    const hidden = (id: string) => (find('data-more', id) as unknown as { hidden: boolean }).hidden;
    expect(hidden('page')).toBe(true);
    expect(hidden('export')).toBe(true);
    expect(hidden('shortcuts')).toBeFalsy();
    // Add page from the menu adds a page, as the Page button does.
    const before = editor.getDocument().sheets.length;
    click(find('data-more', 'page'));
    expect(editor.getDocument().sheets).toHaveLength(before + 1);
  });

  test('More → Keyboard shortcuts opens the dialog', () => {
    const { root, find } = mount();
    click(root.descendants().find((el) => classOf(el) === 'devella-action-more'));
    click(find('data-more', 'shortcuts'));
    const dialog = root.descendants().find((el) => classOf(el) === 'devella-keys');
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    // Description left, keys right.
    const row = dialog?.descendants().find((el) => classOf(el) === 'devella-keys-row');
    expect(row?.children.map((el) => el.tagName.toLowerCase())).toEqual(['span', 'kbd']);
  });

  test('the search filters rows and groups; Esc clears it, then closes', () => {
    const { root, find } = mount();
    click(root.descendants().find((el) => classOf(el) === 'devella-action-more'));
    click(find('data-more', 'shortcuts'));
    const dialog = root.descendants().find((el) => classOf(el) === 'devella-keys');
    const input = dialog
      ?.descendants()
      .find((el) => el.tagName.toLowerCase() === 'input') as unknown as {
      value: string;
    } & FakeElement;
    const shown = () =>
      dialog
        ?.descendants()
        .filter(
          (el) =>
            classOf(el) === 'devella-keys-row' && !(el as unknown as { hidden: boolean }).hidden,
        )
        .map((el) => el.children[0]?.textContent);
    const groups = () =>
      dialog
        ?.descendants()
        .filter(
          (el) =>
            classOf(el) === 'devella-keys-group' && !(el as unknown as { hidden: boolean }).hidden,
        )
        .map((el) => el.children[0]?.textContent);
    const none = dialog
      ?.descendants()
      .find((el) => classOf(el) === 'devella-keys-none') as unknown as {
      hidden: boolean;
    };
    const type = (value: string) => {
      input.value = value;
      input.dispatch({ type: 'input' });
    };
    type('ctrl + shift z');
    expect(shown()).toEqual(['Redo']);
    expect(groups()).toEqual(['Editing']);
    type('writing');
    expect(shown()).toEqual([
      'Bold',
      'Underline',
      'Add or edit a link',
      'Bulleted list',
      'Numbered list',
    ]);
    type('zzz');
    expect(shown()).toEqual([]);
    expect(none.hidden).toBe(false);
    const esc = { type: 'keydown', key: 'Escape', preventDefault() {}, stopPropagation() {} };
    dialog?.dispatch(esc);
    expect(input.value).toBe('');
    expect(none.hidden).toBe(true);
    expect(root.descendants().some((el) => classOf(el) === 'devella-keys')).toBe(true);
    dialog?.dispatch(esc);
    expect(root.descendants().some((el) => classOf(el) === 'devella-keys')).toBe(false);
  });
});

describe('the shortcut list', () => {
  test('lists the registries, written the platform way', () => {
    const groups = shortcutGroups(t, false);
    expect(groups.map((g) => g.title)).toEqual(['Tools', 'Editing', 'Canvas', 'Writing']);
    const all = groups.flatMap((g) => g.rows.map(({ keys, label }) => ({ keys, label })));
    expect(all).toContainEqual({ keys: 'W', label: 'Washi tape' });
    expect(all).toContainEqual({ keys: 'Ctrl + Shift + Z', label: 'Redo' });
    expect(all).toContainEqual({ keys: 'Ctrl + Shift + E', label: 'Export' });
    expect(all).toContainEqual({ keys: 'Ctrl + B', label: 'Bold' });
    const mac = shortcutGroups(t, true).flatMap((g) => g.rows);
    const redo = mac.find((row) => row.label === 'Redo');
    expect(redo?.keys).toBe('⌘ + ⇧ + Z');
    // A Mac user can search by the modifiers' names.
    expect(redo?.words).toContain('cmd');
    expect(redo?.words).toContain('shift');
    expect(mac).toContainEqual(
      expect.objectContaining({ keys: '⌘ + scroll', label: 'Zoom in or out' }),
    );
  });
});
