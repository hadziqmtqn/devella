import { describe, expect, test } from 'vitest';
import { createEditor, englishMessages } from '../src';
import { keyForTool, TOOL_SHORTCUTS, toolForKey } from '../src/shortcuts/tools';
import { GroupMemory } from '../src/ui/toolbar/groups';
import { groupTools, SLOTS } from '../src/ui/toolbar/model';
import { isGrouped, TOOLBAR_STEPS, toolbarSize } from '../src/ui/toolbar/responsive';
import { type FakeElement, fakeContainer } from './fake-dom';

describe('tool shortcuts', () => {
  test("the spec's keys and the prototype's Insert keys", () => {
    expect(TOOL_SHORTCUTS).toMatchObject({
      v: 'select',
      t: 'text',
      n: 'note',
      r: 'rect',
      o: 'ellipse',
      d: 'diamond',
      l: 'line',
      a: 'arrow',
      h: 'highlighter',
      p: 'pen',
      e: 'eraser',
      s: 'lasso',
      c: 'todo',
      g: 'table',
      i: 'image',
      w: 'washi',
    });
    expect(toolForKey('R')).toBe('rect');
    expect(toolForKey('constructor')).toBeUndefined();
    expect(toolForKey('x')).toBeUndefined();
    expect(keyForTool('arrow')).toBe('A');
    expect(keyForTool('sticker')).toBeUndefined();
  });
});

describe('GroupMemory', () => {
  test('shows the first tool until another of the group is used', () => {
    const memory = new GroupMemory({ shape: ['rect', 'ellipse'], pen: ['pen', 'eraser'] });
    expect(memory.shown('shape')).toBe('rect');
    expect(memory.use('ellipse')).toEqual(['shape']);
    expect(memory.shown('shape')).toBe('ellipse');
    expect(memory.use('ellipse')).toEqual([]);
    expect(memory.use('select')).toEqual([]);
    expect(memory.shown('shape')).toBe('ellipse');
    expect(memory.shown('pen')).toBe('pen');
    expect(memory.groupOf('eraser')).toBe('pen');
    expect(memory.shown('nope')).toBeUndefined();
  });

  test('a tool in two groups (pen, and ink at the grouped size) updates both', () => {
    const memory = new GroupMemory(groupTools());
    expect(memory.use('eraser').sort()).toEqual(['ink', 'pen']);
    expect(memory.shown('ink')).toBe('eraser');
    memory.use('highlighter');
    expect(memory.shown('ink')).toBe('highlighter');
    expect(memory.shown('pen')).toBe('eraser');
  });
});

describe('toolbar model', () => {
  test('8 buttons at full size, with separators between the groups', () => {
    const full = SLOTS.filter((s) => s !== 'separator' && !(s.kind === 'group' && s.grouped));
    expect(full).toHaveLength(8);
    expect(SLOTS.filter((s) => s === 'separator')).toHaveLength(3);
  });

  test('every label is in en.json', () => {
    const keys: string[] = [];
    for (const slot of SLOTS) {
      if (slot === 'separator') continue;
      if (slot.kind === 'tool') keys.push(slot.tool.label);
      if (slot.kind === 'group') keys.push(slot.label, ...slot.tools.map((t) => t.label));
      if (slot.kind === 'insert') keys.push(slot.label, ...slot.items.map((i) => i.label));
    }
    for (const key of keys) expect(englishMessages).toHaveProperty([key]);
  });

  test('the toolbar shrinks in steps as the editor narrows', () => {
    expect(toolbarSize(0)).toBe('full');
    expect(toolbarSize(1440)).toBe('full');
    expect(toolbarSize(TOOLBAR_STEPS.full - 1)).toBe('compact');
    expect(toolbarSize(820)).toBe('grouped');
    expect(toolbarSize(390)).toBe('bottom');
    expect(isGrouped('compact')).toBe(false);
    expect(isGrouped('bottom')).toBe(true);
  });
});

describe('the built-in toolbar', () => {
  const mount = (options = {}) => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, options);
    const bar = root.descendants().find((el) => el.getAttribute('aria-label') === 'Tools');
    const slot = (id: string) =>
      bar?.descendants().find((el) => el.getAttribute('data-slot') === id) as FakeElement;
    const click = (el: FakeElement, detail = 1) =>
      el.dispatch({ type: 'click', detail, preventDefault() {} });
    return { editor, root, bar, slot, click };
  };

  test('picks tools and shows the tool in use, whatever picked it', () => {
    const { editor, slot, click } = mount();
    expect(slot('select').getAttribute('aria-pressed')).toBe('true');
    click(slot('text'));
    expect(editor.getTool()).toBe('text');
    expect(slot('text').getAttribute('aria-pressed')).toBe('true');
    expect(slot('select').getAttribute('aria-pressed')).toBe('false');
    editor.setTool('note');
    expect(slot('note').getAttribute('aria-pressed')).toBe('true');
    expect(slot('text').getAttribute('aria-pressed')).toBe('false');
  });

  test('a group button shows its last tool; a click picks it, a click while on opens a menu', () => {
    const { editor, root, slot, click } = mount();
    const shape = slot('shape');
    expect(shape.getAttribute('data-tool')).toBe('rect');
    expect(shape.getAttribute('aria-pressed')).toBe('false');
    editor.setTool('diamond');
    expect(shape.getAttribute('data-tool')).toBe('diamond');
    expect(shape.getAttribute('aria-label')).toBe('Diamond');
    expect(shape.getAttribute('aria-pressed')).toBe('true');
    editor.setTool('select');
    expect(shape.getAttribute('data-tool')).toBe('diamond');
    click(shape);
    expect(editor.getTool()).toBe('diamond');
    const menuOf = () => root.descendants().find((el) => el.getAttribute('role') === 'menu');
    expect(menuOf()).toBeUndefined();
    click(shape);
    const menu = menuOf() as FakeElement;
    expect(shape.getAttribute('aria-expanded')).toBe('true');
    const items = menu.children;
    expect(items.map((el) => el.getAttribute('data-item'))).toEqual([
      'rect',
      'ellipse',
      'diamond',
      'line',
      'arrow',
    ]);
    expect(items[2]?.getAttribute('aria-checked')).toBe('true');
    click(items[4] as FakeElement);
    expect(editor.getTool()).toBe('arrow');
    expect(menuOf()).toBeUndefined();
    expect(shape.getAttribute('data-tool')).toBe('arrow');
    expect(shape.getAttribute('aria-expanded')).toBe('false');
  });

  test('every toolbar tool is built and picks its tool', () => {
    const { editor, slot, click } = mount();
    // The lasso is built (#30).
    expect(slot('lasso').getAttribute('aria-disabled')).toBeNull();
    click(slot('lasso'));
    expect(editor.getTool()).toBe('lasso');
    expect(slot('lasso').getAttribute('aria-label')).toBe('Lasso');
    // The pen, highlighter and eraser are built (#28).
    expect(slot('pen').getAttribute('aria-disabled')).toBeNull();
    click(slot('highlighter'));
    expect(editor.getTool()).toBe('highlighter');
  });

  test('the Insert menu picks the to-do and table tools; the rest are disabled', () => {
    const { editor, root, slot, click } = mount();
    click(slot('insert'));
    const menu = root.descendants().find((el) => el.getAttribute('role') === 'menu') as FakeElement;
    const item = (id: string) =>
      menu.children.find((el) => el.getAttribute('data-item') === id) as FakeElement;
    expect(menu.children.map((el) => el.getAttribute('aria-keyshortcuts'))).toEqual([
      'C',
      'G',
      'I',
      null,
      'W',
    ]);
    expect(item('image').getAttribute('aria-disabled')).toBe('true');
    click(item('washi'));
    expect(editor.getTool()).toBe('select');
    click(item('table'));
    expect(editor.getTool()).toBe('table');
  });

  test('can be hidden alone, and with all UI', () => {
    expect(mount({ ui: { tools: false } }).bar).toBeUndefined();
    expect(mount({ toolbar: false }).bar).toBeUndefined();
    const { editor, root, bar } = mount();
    expect(bar?.getAttribute('aria-label')).toBe('Tools');
    editor.destroy();
    expect(root.descendants()).toHaveLength(0);
  });
});

describe('tool keys', () => {
  test('C and G pick the to-do and table tools; H, P and E pick the ink tools; keys for tools not built yet do nothing', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { toolbar: false });
    const key = (k: string) =>
      root.dispatch({
        type: 'keydown',
        key: k,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        repeat: false,
        isComposing: false,
        defaultPrevented: false,
        composedPath: () => [root],
        preventDefault() {
          this.defaultPrevented = true;
        },
      });
    key('c');
    expect(editor.getTool()).toBe('todo');
    key('g');
    expect(editor.getTool()).toBe('table');
    for (const k of ['i', 'w']) {
      expect(key(k).defaultPrevented).toBe(false);
      expect(editor.getTool()).toBe('table');
    }
    key('s');
    expect(editor.getTool()).toBe('lasso');
    key('h');
    expect(editor.getTool()).toBe('highlighter');
    key('p');
    expect(editor.getTool()).toBe('pen');
    key('e');
    expect(editor.getTool()).toBe('eraser');
    key('v');
    expect(editor.getTool()).toBe('select');
  });
});
