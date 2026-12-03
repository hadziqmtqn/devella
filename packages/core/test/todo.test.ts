// To-do lists: the layout and its height, how they draw, the commands (each one undo step), and
// making, ticking and typing into them through the editor with the events a browser sends.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createDocumentStore,
  createEditor,
  createTranslator,
  type Document,
  type Element,
  loadDocument,
  renderScene,
  type ShapeElement,
  type TodoElement,
  todoLayout,
  todoPartAt,
  toSvgString,
} from '../src';
import { elementBoxes, measureBlock } from '../src/model/geometry';
import { renderTodo } from '../src/todo';
import {
  checkAllTodoItems,
  insertTodoItem,
  removeDoneTodoItems,
  removeTodoItem,
  styleTodos,
  tidyTodo,
  toggleTodoItem,
} from '../src/todo/commands';
import { type FakeElement, fakeContainer } from './fake-dom';
import { style } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[]): Document {
  return {
    schemaVersion: 2,
    id: 'doc_todo',
    title: 'To-do',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
}

const list = (extra: Partial<TodoElement> = {}): TodoElement => ({
  id: 'list',
  type: 'todo',
  parentId: null,
  x: 300,
  y: 300,
  rotation: 0,
  z: 0,
  locked: false,
  title: 'Groceries',
  items: [
    { text: 'Milk', done: false },
    { text: 'Eggs', done: true },
    { text: 'Bread', done: false },
  ],
  width: 280,
  color: '#ffffff',
  style,
  checkStyle: 'bullet',
  ...extra,
});

const t = createTranslator();
const svgOf = (el: TodoElement, interactive = false) =>
  toSvgString(renderTodo(Object.freeze(el), { idPrefix: 't', t, interactive }));

describe('to-do layout', () => {
  test('the card grows with each item and with an item that wraps', () => {
    const empty = todoLayout(list({ items: [] }));
    const one = todoLayout(list({ items: [{ text: 'Milk', done: false }] }));
    const two = todoLayout(
      list({
        items: [
          { text: 'Milk', done: false },
          { text: 'Eggs', done: false },
        ],
      }),
    );
    expect(one.height).toBeGreaterThan(empty.height);
    expect(two.height - one.height).toBeCloseTo(one.height - empty.height);
    const long = 'a much longer task that cannot fit on one line of a narrow card';
    const wrapped = todoLayout(list({ items: [{ text: long, done: false }] }));
    expect(wrapped.items[0]?.text.lines.length).toBeGreaterThan(1);
    expect(wrapped.height).toBeGreaterThan(one.height);
    // Items stack under each other, below the title and the progress bar.
    expect(two.items[0]?.top).toBeGreaterThan(two.barTop);
    expect(two.items[1]?.top).toBeCloseTo(
      (two.items[0]?.top ?? 0) + (two.items[0]?.text.height ?? 0),
    );
  });

  test('progress counts the checked items', () => {
    expect(todoLayout(list())).toMatchObject({ done: 1, total: 3 });
    expect(todoLayout(list({ items: [] }))).toMatchObject({ done: 0, total: 0 });
  });

  test('the box is as tall as the content, for selection, lines and loading', () => {
    const el = Object.freeze(list());
    const height = todoLayout(el).height;
    expect(elementBoxes.todo?.(el)).toEqual({ x: 300, y: 300, width: 280, height });
    expect(measureBlock(el)).toEqual({ width: 280, height });
  });

  test('a v1 line ending at a to-do list is bound to it when loaded', () => {
    const el = list();
    const height = todoLayout(Object.freeze(list())).height;
    const arrow: ShapeElement = {
      id: 'arrow',
      type: 'shape',
      shape: 'arrow',
      parentId: null,
      x: 100,
      y: 300 + height / 2,
      width: 195,
      height: 0,
      rotation: 0,
      z: 1,
      locked: false,
      stroke: 'auto',
      fill: null,
      strokeStyle: 'neat',
      wobble: 0,
      seed: 1,
    };
    const input = { ...docWith([el, arrow]), schemaVersion: 1 };
    const loaded = loadDocument(structuredClone(input), { measure: measureBlock });
    expect((loaded.elements[1] as ShapeElement).endBinding).toEqual({ elementId: 'list' });
  });

  test('the part under a point: checkbox, item text, title and "+ Add task"', () => {
    const el = Object.freeze(list());
    const L = todoLayout(el);
    const check = L.items[1]?.check ?? { x: 0, y: 0, size: 0 };
    const at = (x: number, y: number, addWidth = 0) =>
      todoPartAt(el, { x: el.x + x, y: el.y + y }, 2, addWidth);
    expect(at(check.x + check.size / 2, check.y + check.size / 2)).toEqual({
      kind: 'check',
      index: 1,
    });
    expect(at(L.pad + L.indent + 20, (L.items[2]?.top ?? 0) + 4)).toEqual({
      kind: 'item',
      index: 2,
    });
    expect(at(L.pad + 10, L.titleTop + 4)).toEqual({ kind: 'title' });
    const foot = L.footTop + L.footHeight / 2;
    expect(at(L.pad + 10, foot, 80)).toEqual({ kind: 'add' });
    // Not drawn (an export, a viewer): nothing to press.
    expect(at(L.pad + 10, foot, 0)).toBeNull();
    expect(at(-20, 10)).toBeNull();
  });
});

describe('drawing a to-do list', () => {
  test('round checks, a green one with a tick when done, and the done item faded', () => {
    const svg = svgOf(list());
    expect(svg).toContain('data-todo-card');
    expect(svg).toMatch(/<g data-todo-check="1" data-done="">\s*<circle[^>]*fill="#2f8a72"/);
    expect(svg).toMatch(/<g data-todo-check="0"><circle[^>]*fill="none"/);
    expect(svg).toMatch(/data-todo-item="1" data-part="item:1" data-done="" fill-opacity="0.5"/);
    expect(svg).toMatch(/data-todo-title="" data-part="title"/);
    expect(svg).not.toMatch(/data-todo-item="0"[^>]*fill-opacity/);
  });

  test('square checks are drawn by hand, the same way every time', () => {
    const svg = svgOf(list({ checkStyle: 'box' }));
    expect(svg).not.toContain('<circle');
    expect(svg).toMatch(/<g data-todo-check="0"><path/);
    expect(svgOf(list({ checkStyle: 'box' }))).toBe(svg);
  });

  test('the progress bar fills with the checked share and shows done/total', () => {
    const L = todoLayout(Object.freeze(list()));
    const svg = svgOf(list());
    expect(svg).toContain('data-todo-progress="" data-done="1" data-total="3"');
    const width = Number(/data-todo-bar=""[^>]*width="([\d.]+)"/.exec(svg)?.[1]);
    expect(width).toBeCloseTo(L.barWidth / 3, 1);
    expect(svg).toMatch(/data-todo-count=""[^>]*>1\/3</);
    // Nothing checked: no fill.
    expect(svgOf(list({ items: [{ text: 'Milk', done: false }] }))).not.toContain('data-todo-bar');
  });

  test('the card colour fills it, and auto ink is light on a dark card', () => {
    const svg = svgOf(list({ color: '#2b2840' }));
    expect(svg).toMatch(/data-todo-card=""[^>]*fill="#2b2840"/);
    expect(svg).toMatch(/data-todo-title=""/);
    expect(svg).not.toMatch(/data-todo-title=""[^>]*fill="#2b2840"/);
  });

  test('"+ Add task" is drawn in the editor only, not in an export', () => {
    expect(svgOf(list(), true)).toContain('data-todo-add');
    expect(svgOf(list(), false)).not.toContain('data-todo-add');
    const exported = toSvgString(
      renderScene(createDocumentStore(docWith([list()])).document, { idPrefix: 'x' }),
    );
    expect(exported).toContain('data-todo-card');
    expect(exported).not.toContain('data-todo-add');
  });
});

describe('to-do commands', () => {
  const store = () => createDocumentStore(docWith([list()]));
  const items = (s: ReturnType<typeof store>) => (s.document.elements[0] as TodoElement).items;

  test('add, toggle and remove are each one undo step', () => {
    const s = store();
    s.change((draft) => insertTodoItem(draft, 'list', { text: 'Tea' }, 1));
    expect(items(s).map((item) => item.text)).toEqual(['Milk', 'Tea', 'Eggs', 'Bread']);
    s.change((draft) => toggleTodoItem(draft, 'list', 1));
    expect(items(s)[1]).toEqual({ text: 'Tea', done: true });
    s.change((draft) => removeTodoItem(draft, 'list', 0));
    expect(items(s).map((item) => item.text)).toEqual(['Tea', 'Eggs', 'Bread']);
    s.undo();
    expect(items(s)).toHaveLength(4);
    s.undo();
    expect(items(s)[1]?.done).toBe(false);
    s.undo();
    expect(items(s)).toHaveLength(3);
    expect(s.undo()).toBe(false);
  });

  test('check all, uncheck all and remove completed', () => {
    const s = store();
    s.change((draft) => checkAllTodoItems(draft, 'list', true));
    expect(items(s).every((item) => item.done)).toBe(true);
    s.change((draft) => checkAllTodoItems(draft, 'list', false));
    expect(items(s).some((item) => item.done)).toBe(false);
    s.undo();
    s.change((draft) => removeDoneTodoItems(draft, 'list'));
    expect(items(s)).toEqual([]);
  });

  test('a command that changes nothing leaves no undo step', () => {
    const s = store();
    s.change((draft) => {
      expect(toggleTodoItem(draft, 'list', 9)).toBe(false);
      expect(removeTodoItem(draft, 'list', -1)).toBe(false);
      expect(styleTodos(draft, ['list'], { color: '#ffffff' })).toBe(false);
    });
    expect(s.undo()).toBe(false);
  });

  test('tidying takes out blank items and gives an empty title the default back', () => {
    const s = createDocumentStore(
      docWith([
        list({
          title: ' ',
          items: [
            { text: 'Milk', done: false },
            { text: '  ', done: false },
          ],
        }),
      ]),
    );
    s.change((draft) => tidyTodo(draft, 'list', 'To-do list'));
    const el = s.document.elements[0] as TodoElement;
    expect(el.title).toBe('To-do list');
    expect(el.items).toEqual([{ text: 'Milk', done: false }]);
  });
});

// An editor whose canvas sits at the page's top-left corner, so screen = world at zoom 1.
function mount(initial: Element[] = []) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, { document: docWith(initial) });
  const svg = root.children[0] as FakeElement & Record<string, unknown>;
  const captured = new Set<number>();
  Object.assign(svg, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id),
  });
  const mouse = { button: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
  const pointer = (type: string, x: number, y: number) =>
    svg.dispatch({ type, clientX: x, clientY: y, pointerId: 1, ...mouse, preventDefault() {} });
  const click = (x: number, y: number) => {
    pointer('pointerdown', x, y);
    pointer('pointerup', x, y);
  };
  const doubleClick = (x: number, y: number) => {
    click(x, y);
    click(x, y);
    pointer('dblclick', x, y);
  };
  const drag = (from: [number, number], to: [number, number]) => {
    pointer('pointerdown', ...from);
    pointer('pointermove', ...to);
    pointer('pointerup', ...to);
  };
  type Area = FakeElement & {
    value: string;
    hidden: boolean;
    selectionStart?: number;
    selectionEnd?: number;
  };
  const area = () => root.children.find((el) => el.tagName === 'textarea') as Area | undefined;
  const editingLabel = () => {
    const a = area();
    return a && !a.hidden ? a.getAttribute('aria-label') : null;
  };
  const type = (value: string, caret = value.length) => {
    const a = area() as Area;
    a.value = value;
    a.selectionStart = caret;
    a.selectionEnd = caret;
    a.dispatch({ type: 'input' });
  };
  const areaKey = (k: string, caret?: number) => {
    const a = area() as Area;
    const at = caret ?? a.value.length;
    a.selectionStart = at;
    a.selectionEnd = at;
    return a.dispatch({
      type: 'keydown',
      key: k,
      ...mouse,
      isComposing: false,
      defaultPrevented: false,
      stopPropagation() {},
      preventDefault() {
        this.defaultPrevented = true;
      },
    });
  };
  const todo = (id = 'list') =>
    editor.getDocument().elements.find((el) => el.id === id) as TodoElement;
  const texts = (id?: string) => todo(id).items.map((item) => item.text);
  // Where a part of list `id` is on screen.
  const checkAt = (index: number, id?: string): [number, number] => {
    const el = todo(id);
    const c = todoLayout(el).items[index]?.check ?? { x: 0, y: 0, size: 0 };
    return [el.x + c.x + c.size / 2, el.y + c.y + c.size / 2];
  };
  const itemAt = (index: number, id?: string): [number, number] => {
    const el = todo(id);
    const L = todoLayout(el);
    return [el.x + L.pad + L.indent + 15, el.y + (L.items[index]?.top ?? 0) + 6];
  };
  const addAt = (id?: string): [number, number] => {
    const el = todo(id);
    const L = todoLayout(el);
    return [el.x + L.pad + 12, el.y + L.footTop + L.footHeight / 2];
  };
  return {
    editor,
    root,
    click,
    doubleClick,
    drag,
    area,
    editingLabel,
    type,
    areaKey,
    todo,
    texts,
    checkAt,
    itemAt,
    addAt,
  };
}

describe('the to-do tool', () => {
  test('a click makes a list and types into its first item; Enter starts the next', () => {
    const { editor, click, type, areaKey, editingLabel } = mount();
    editor.setTool('todo');
    expect(editor.getTool()).toBe('todo');
    click(120, 140);
    const el = editor.getDocument().elements[0] as TodoElement;
    expect(el).toMatchObject({
      type: 'todo',
      title: 'To-do list',
      items: [{ text: '', done: false }],
      width: 280,
      x: 100,
      y: 120,
      color: '#ffffff',
      checkStyle: 'bullet',
    });
    expect(editor.getTool()).toBe('select');
    expect(editor.getSelection()).toEqual([el.id]);
    expect(editingLabel()).toBe('Task 1');

    type('Milk');
    type('Milk\n'); // Enter: the browser types a line break
    expect(editingLabel()).toBe('Task 2');
    type('Eggs');
    areaKey('Escape');
    expect(editingLabel()).toBeNull();
    const made = editor.getDocument().elements[0] as TodoElement;
    expect(made.items).toEqual([
      { text: 'Milk', done: false },
      { text: 'Eggs', done: false },
    ]);
    // Making it and typing its items: one step.
    expect(editor.undo()).toBe(true);
    expect(editor.getDocument().elements).toEqual([]);
    expect(editor.undo()).toBe(false);
  });

  test('a drag makes a list as wide as the drag, at least 180 px', () => {
    const { editor, drag } = mount();
    editor.setTool('todo');
    drag([100, 100], [500, 160]);
    expect(editor.getDocument().elements[0]).toMatchObject({ x: 100, y: 100, width: 400 });
    editor.setTool('todo');
    drag([600, 100], [650, 160]);
    expect(editor.getDocument().elements[1]).toMatchObject({ x: 600, width: 180 });
  });

  test('tool options set the card colour, check style and text', () => {
    const { editor, click, areaKey } = mount();
    editor.setTool('todo', { color: '#fff2b8', checkStyle: 'box', font: 'Caveat', fontSize: 30 });
    click(100, 100);
    areaKey('Escape');
    expect(editor.getDocument().elements[0]).toMatchObject({
      color: '#fff2b8',
      checkStyle: 'box',
      style: { font: 'Caveat', fontSize: 30 },
    });
  });

  test('Esc right away keeps the list, without the empty item', () => {
    const { editor, click, areaKey } = mount();
    editor.setTool('todo');
    click(100, 100);
    areaKey('Escape');
    expect(editor.getDocument().elements[0]).toMatchObject({ type: 'todo', items: [] });
  });
});

describe('ticking and typing in a to-do list', () => {
  test('a click on a checkbox ticks it, and again opens it: one undo step each', () => {
    const { editor, click, todo, checkAt } = mount([list()]);
    click(...checkAt(0));
    expect(todo().items[0]?.done).toBe(true);
    click(...checkAt(1));
    expect(todo().items[1]?.done).toBe(false);
    // Ticking does not select the list or start typing.
    expect(editor.getSelection()).toEqual([]);
    expect(editor.undo()).toBe(true);
    expect(todo().items[1]?.done).toBe(true);
    expect(editor.undo()).toBe(true);
    expect(todo().items[0]?.done).toBe(false);
    expect(editor.undo()).toBe(false);
  });

  test('a locked list does not tick', () => {
    const { click, todo, checkAt } = mount([list({ locked: true })]);
    click(...checkAt(0));
    expect(todo().items[0]?.done).toBe(false);
  });

  test('"+ Add task" adds an item to type in; left empty it leaves no step', () => {
    const { editor, click, type, areaKey, texts, addAt, editingLabel } = mount([list()]);
    click(...addAt());
    expect(texts()).toEqual(['Milk', 'Eggs', 'Bread', '']);
    expect(editingLabel()).toBe('Task 4');
    areaKey('Enter'); // Enter on an empty item ends the edit
    expect(editingLabel()).toBeNull();
    expect(texts()).toEqual(['Milk', 'Eggs', 'Bread']);
    expect(editor.undo()).toBe(false);

    click(...addAt());
    type('Tea');
    areaKey('Escape');
    expect(texts()).toEqual(['Milk', 'Eggs', 'Bread', 'Tea']);
    expect(editor.undo()).toBe(true);
    expect(texts()).toEqual(['Milk', 'Eggs', 'Bread']);
  });

  test('a double-click on an item types into that item, which the textarea covers', () => {
    const { root, doubleClick, itemAt, editingLabel, area, areaKey } = mount([list()]);
    doubleClick(...itemAt(2));
    expect(editingLabel()).toBe('Task 3');
    expect(area()?.value).toBe('Bread');
    // Only that line's drawn text is hidden while it is typed in.
    vi.advanceTimersByTime(20);
    const part = (name: string) => root.find('data-part', name)[0]?.getAttribute('visibility');
    expect(part('item:2')).toBe('hidden');
    expect(part('item:1')).toBeNull();
    expect(part('title')).toBeNull();
    areaKey('ArrowUp', 0);
    vi.advanceTimersByTime(20);
    expect(part('item:2')).toBeNull();
    expect(part('item:1')).toBe('hidden');
  });

  test('Enter in the middle of an item splits it', () => {
    const { editor, type, texts, editingLabel, area } = mount([list()]);
    editor.editText('list', 2);
    type('Bre\nad', 4);
    expect(texts()).toEqual(['Milk', 'Eggs', 'Bre', 'ad']);
    expect(editingLabel()).toBe('Task 4');
    expect(area()?.value).toBe('ad');
  });

  test('typing before the textarea takes focus back keeps its caret', () => {
    const { editor, type, area, texts } = mount([list()]);
    editor.editText('list', 0);
    const a = area() as FakeElement & { selectionStart?: number; selectionEnd?: number };
    Object.assign(a, {
      setSelectionRange(start: number, end: number) {
        a.selectionStart = start;
        a.selectionEnd = end;
      },
    });
    type('Milk\n'); // the next item opens with the caret at its start, then takes focus again
    type('Tea'); // typed at once, before that
    vi.advanceTimersByTime(1);
    expect(a.selectionStart).toBe(3);
    expect(texts()).toEqual(['Milk', 'Tea', 'Eggs', 'Bread']);
  });

  test('Enter on the title starts a first item', () => {
    const { editor, type, texts, todo, editingLabel } = mount([list()]);
    editor.editText('list', 'title');
    expect(editingLabel()).toBe('To-do list title');
    type('Groceries\n');
    expect(todo().title).toBe('Groceries');
    expect(texts()).toEqual(['', 'Milk', 'Eggs', 'Bread']);
    expect(editingLabel()).toBe('Task 1');
  });

  test('Backspace at the start joins an item to the one above; Delete at the end the next', () => {
    const { editor, areaKey, texts, editingLabel, area } = mount([list()]);
    editor.editText('list', 1);
    areaKey('Backspace', 0);
    expect(texts()).toEqual(['MilkEggs', 'Bread']);
    expect(editingLabel()).toBe('Task 1');
    expect(area()?.value).toBe('MilkEggs');
    areaKey('Delete');
    expect(texts()).toEqual(['MilkEggsBread']);
    areaKey('Escape');
    // The whole edit is one step.
    expect(editor.undo()).toBe(true);
    expect(texts()).toEqual(['Milk', 'Eggs', 'Bread']);
  });

  test('Up and Down move between the title and the items', () => {
    const { editor, areaKey, editingLabel, area } = mount([list()]);
    editor.editText('list', 0);
    areaKey('ArrowUp', 0);
    expect(editingLabel()).toBe('To-do list title');
    expect(area()?.value).toBe('Groceries');
    areaKey('ArrowDown');
    areaKey('ArrowDown');
    expect(editingLabel()).toBe('Task 2');
    expect(area()?.value).toBe('Eggs');
    areaKey('ArrowDown');
    areaKey('ArrowDown'); // already on the last item
    expect(editingLabel()).toBe('Task 3');
  });

  test('items emptied while typing are taken out when the edit ends', () => {
    const { editor, type, areaKey, texts } = mount([list()]);
    editor.editText('list', 0);
    type('');
    areaKey('Escape');
    expect(texts()).toEqual(['Eggs', 'Bread']);
  });
});

describe('the to-do API', () => {
  test('each command is one undo step', () => {
    const { editor, texts, todo } = mount([list()]);
    expect(editor.addTodoItem('list', { text: 'Tea', index: 0 })).toBe(0);
    expect(editor.toggleTodoItem('list', 0)).toBe(true);
    expect(editor.setTodoItem('list', 1, { text: 'Oat milk' })).toBe(true);
    expect(editor.removeTodoItem('list', 3)).toBe(true);
    expect(editor.setTodoTitle('list', 'Shop')).toBe(true);
    expect(editor.checkAllTodoItems('list')).toBe(true);
    expect(editor.removeDoneTodoItems('list')).toBe(true);
    expect(texts()).toEqual([]);
    for (let i = 0; i < 7; i++) expect(editor.undo()).toBe(true);
    expect(editor.undo()).toBe(false);
    expect(todo()).toEqual(list());
  });

  test('commands that change nothing report false and leave no step', () => {
    const { editor } = mount([list()]);
    expect(editor.toggleTodoItem('list', 7)).toBe(false);
    expect(editor.removeTodoItem('nope', 0)).toBe(false);
    expect(editor.addTodoItem('nope')).toBe(-1);
    expect(editor.setTodoTitle('list', 'Groceries')).toBe(false);
    expect(editor.setTodoItem('list', 0, { text: 'Milk' })).toBe(false);
    expect(editor.undo()).toBe(false);
  });

  test('setTodoStyle changes the selected lists, or the ones named', () => {
    const { editor, todo } = mount([list(), list({ id: 'other', x: 700 })]);
    editor.setSelection(['list']);
    expect(editor.setTodoStyle({ color: '#fff2b8', checkStyle: 'box' })).toBe(true);
    expect(todo()).toMatchObject({ color: '#fff2b8', checkStyle: 'box' });
    expect(todo('other')).toMatchObject({ color: '#ffffff', checkStyle: 'bullet' });
    expect(editor.setTodoStyle({ checkStyle: 'box' }, ['other'])).toBe(true);
    expect(todo('other').checkStyle).toBe('box');
    // A bad value is ignored.
    expect(editor.setTodoStyle({ checkStyle: 'star' as 'box' }, ['other'])).toBe(false);
  });

  test('a command on the list being typed in ends the edit first', () => {
    const { editor, type, texts, editingLabel } = mount([list()]);
    editor.editText('list', 0);
    type('');
    expect(editor.removeTodoItem('list', 0)).toBe(true);
    expect(editingLabel()).toBeNull();
    // The edit ended (taking the emptied item out), then item 0 ("Eggs") went.
    expect(texts()).toEqual(['Bread']);
  });

  test('addTodoItem with edit starts typing in the new item', () => {
    const { editor, editingLabel, type, areaKey, texts } = mount([list()]);
    expect(editor.addTodoItem('list', { edit: true, index: 1 })).toBe(1);
    expect(editingLabel()).toBe('Task 2');
    type('Tea');
    areaKey('Escape');
    expect(texts()).toEqual(['Milk', 'Tea', 'Eggs', 'Bread']);
  });
});
