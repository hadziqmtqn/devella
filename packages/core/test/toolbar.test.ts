import { describe, expect, test, vi } from 'vitest';
import { createEditor, englishMessages } from '../src';
import { keyForTool, TOOL_SHORTCUTS, toolForKey } from '../src/shortcuts/tools';
import { GroupMemory, groupClick } from '../src/ui/toolbar/groups';
import { groupTools, SLOTS, withoutHistory } from '../src/ui/toolbar/model';
import { isGrouped, TOOLBAR_STEPS, toolbarSize } from '../src/ui/toolbar/responsive';
import { type FakeElement, fakeContainer } from './fake-dom';

// The More (⋯) menu of the actions bar is a menu too; these tests look for the toolbar's.
const isMore = (el: FakeElement) =>
  (el as unknown as { className?: string }).className === 'devella-more';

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

describe('groupClick', () => {
  const on = { ready: true, active: true };
  const off = { ready: true, active: false };
  const soon = { ready: false, active: false };
  const mouse = { keyboard: false, pointerType: 'mouse' } as const;
  const touch = { keyboard: false, pointerType: 'touch' } as const;
  const keyboard = { keyboard: true } as const;

  test('a mouse or pen click picks the tool shown, even while it is on', () => {
    expect(groupClick(mouse, off)).toBe('pick');
    expect(groupClick(mouse, on)).toBe('pick');
    expect(groupClick({ keyboard: false, pointerType: 'pen' }, on)).toBe('pick');
  });

  test('a touch tap opens or closes the menu', () => {
    expect(groupClick(touch, off)).toBe('menu');
    expect(groupClick(touch, on)).toBe('menu');
  });

  test('Enter picks the tool, or opens the menu while it is on; a tool not built opens it', () => {
    expect(groupClick(keyboard, off)).toBe('pick');
    expect(groupClick(keyboard, on)).toBe('menu');
    expect(groupClick(keyboard, soon)).toBe('menu');
    expect(groupClick(mouse, soon)).toBe('menu');
  });
});

describe('toolbar model', () => {
  test('9 tool buttons at full size, with separators between the groups, then Undo and Redo', () => {
    const full = SLOTS.filter(
      (s) => s !== 'separator' && s.kind !== 'history' && !(s.kind === 'group' && s.grouped),
    );
    expect(full).toHaveLength(9);
    // Select, Lasso, Hand: the first group.
    expect(full.slice(0, 3).map((s) => (s as { id: string }).id)).toEqual([
      'select',
      'lasso',
      'hand',
    ]);
    expect(SLOTS.filter((s) => s === 'separator')).toHaveLength(4);
    expect(SLOTS.at(-1)).toEqual({ kind: 'history', id: 'history' });
    const without = withoutHistory(SLOTS);
    expect(without.filter((s) => s === 'separator')).toHaveLength(3);
    expect(without.some((s) => s !== 'separator' && s.kind === 'history')).toBe(false);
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
    expect(toolbarSize(390)).toBe('mobile');
    expect(isGrouped('compact')).toBe(false);
    expect(isGrouped('mobile')).toBe(true);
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

  test('a group button shows its last tool; a mouse click picks it, a tap opens its menu', () => {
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
    const menuOf = () =>
      root.descendants().find((el) => el.getAttribute('role') === 'menu' && !isMore(el));
    expect(menuOf()).toBeUndefined();
    // A second mouse click picks it again; the mouse opens the menu by hovering.
    click(shape);
    expect(editor.getTool()).toBe('diamond');
    expect(menuOf()).toBeUndefined();
    // Enter while it is on opens the menu, and again closes it.
    click(shape, 0);
    expect(menuOf()).toBeDefined();
    click(shape, 0);
    expect(menuOf()).toBeUndefined();
    // A touch tap opens it.
    shape.dispatch({ type: 'pointerdown', pointerType: 'touch', preventDefault() {} });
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

  test('the Insert menu picks the to-do, table and washi tools; Stickers and Library open panels', () => {
    const { editor, root, slot, click } = mount();
    click(slot('insert'));
    const menu = root
      .descendants()
      .find((el) => el.getAttribute('role') === 'menu' && !isMore(el)) as FakeElement;
    const item = (id: string) =>
      menu.children.find((el) => el.getAttribute('data-item') === id) as FakeElement;
    expect(menu.children.map((el) => el.getAttribute('aria-keyshortcuts'))).toEqual([
      'C',
      'G',
      'I',
      null,
      null,
      'W',
    ]);
    expect(item('image').getAttribute('aria-disabled')).toBe('true');
    expect(item('sticker').getAttribute('aria-disabled')).toBeNull();
    expect(item('library').getAttribute('aria-disabled')).toBeNull();
    click(item('washi'));
    expect(editor.getTool()).toBe('washi');
    click(item('table'));
    expect(editor.getTool()).toBe('table');
  });

  test('Library is in the Insert menu with its panel; ui.library false leaves them out (#259)', () => {
    // Opening the panel and placing icons is covered in e2e/library.spec.ts.
    const open = (options = {}) => {
      const { root, slot, click } = mount(options);
      const tip = slot('insert').getAttribute('data-tip');
      click(slot('insert'));
      const menu = root
        .descendants()
        .find((el) => el.getAttribute('role') === 'menu' && !isMore(el)) as FakeElement;
      const items = menu.children.map((el) => el.getAttribute('data-item'));
      const library = menu.children.find((el) => el.getAttribute('data-item') === 'library');
      const panel = root
        .descendants()
        .find((el) => (el as unknown as { className?: string }).className === 'devella-library');
      return { items, library, panel, tip };
    };
    const on = open();
    expect(on.items).toEqual(['todo', 'table', 'image', 'sticker', 'library', 'washi']);
    expect(on.library?.getAttribute('aria-disabled')).toBeNull();
    expect(on.tip).toBe('Insert: to-do list, table, image, stickers, library, washi tape');
    expect((on.panel as unknown as { hidden?: boolean } | undefined)?.hidden).toBe(true);
    const off = open({ ui: { library: false } });
    // Not even dimmed as "Coming soon" (#305).
    expect(off.items).toEqual(['todo', 'table', 'image', 'sticker', 'washi']);
    expect(off.tip).toBe('Insert: to-do list, table, image, stickers, washi tape');
    expect(off.panel).toBeUndefined();
  });

  test('Undo and Redo: dimmed with nothing to do; a press undoes or redoes (#149)', () => {
    vi.useFakeTimers();
    try {
      const { editor, slot, click } = mount();
      const undo = slot('undo');
      const redo = slot('redo');
      expect(undo.getAttribute('aria-label')).toBe('Undo');
      expect(undo.getAttribute('aria-disabled')).toBe('true');
      expect(redo.getAttribute('aria-disabled')).toBe('true');
      editor.addSheet();
      vi.advanceTimersByTime(16);
      expect(undo.getAttribute('aria-disabled')).toBeNull();
      click(undo);
      vi.advanceTimersByTime(16);
      expect(editor.getDocument().sheets).toHaveLength(0);
      expect(undo.getAttribute('aria-disabled')).toBe('true');
      expect(redo.getAttribute('aria-disabled')).toBeNull();
      click(redo);
      expect(editor.getDocument().sheets).toHaveLength(1);
      // A dimmed button does nothing.
      vi.advanceTimersByTime(16);
      click(redo);
      expect(editor.getDocument().sheets).toHaveLength(1);
      editor.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  test('Undo and Redo can be left out with ui.history', () => {
    const { slot } = mount({ ui: { history: false } });
    expect(slot('undo')).toBeUndefined();
  });

  test('the pen and highlighter show the colour they draw with next', () => {
    const { editor, slot } = mount();
    const pen = slot('pen');
    expect(pen.getAttribute('data-swatch')).toBe('');
    expect(pen.style['--devella-swatch']).toBe('var(--dv-label)');
    editor.setDrawingDefaults('highlighter', { color: '#ffd84d' });
    editor.setTool('highlighter');
    expect(slot('highlighter').style['--devella-swatch']).toBe('#ffd84d');
    editor.setTool('eraser');
    expect(slot('pen').getAttribute('data-swatch')).toBeNull();
    editor.destroy();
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
  test('C and G pick the to-do and table tools; H, P, E and W the ink and tape tools; I needs pictures', () => {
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
    expect(key('i').defaultPrevented).toBe(false);
    expect(editor.getTool()).toBe('table');
    key('w');
    expect(editor.getTool()).toBe('washi');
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
