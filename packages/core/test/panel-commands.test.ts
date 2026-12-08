// The commands the settings panel's rows call (#133): text alignment, a shape label's alignment
// and handwriting, table colour and sloppiness, turning blocks, aligning a lone block on its page,
// a checklist's check style and a to-do list's highlight, and natural handwriting drawn in to-do
// lists, tables and shape labels.

import { describe, expect, test } from 'vitest';
import { createEditor, type Document, type Element, type Sheet } from '../src';
import { toSvgString } from '../src/render/svg';
import { renderShape } from '../src/shapes/render';
import { renderTable } from '../src/table';
import { renderTodo } from '../src/todo/render';
import { fakeContainer } from './fake-dom';
import { line, note, rect, style, table, textBox, todo } from './fixtures';

const page: Sheet = {
  id: 'p1',
  name: 'Page 1',
  x: 0,
  y: 0,
  width: 800,
  height: 1000,
  paper: { color: '#fffdf9', template: 'blank', spacing: 28, lineColor: '#d8d4ea' },
  order: 0,
};

function editorWith(elements: Element[], sheets: Sheet[] = []) {
  const doc: Document = {
    schemaVersion: 2,
    id: 'doc',
    title: 'Doc',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets,
    elements,
    assets: {},
  };
  return createEditor(fakeContainer().container, { document: doc, toolbar: false });
}

const byId = (editor: ReturnType<typeof editorWith>, id: string) =>
  editor.getDocument().elements.find((el) => el.id === id) as Element;

const labelled = (id: string) => ({
  ...rect(id, 0, 0),
  label: {
    text: 'Hello there',
    style: { ...style, align: 'center' as const },
    verticalAlign: 'middle' as const,
  },
});

describe('text style', () => {
  test('setTextStyle aligns text boxes, notes and tables, not to-do lists', () => {
    const editor = editorWith([
      textBox('t', 0, 0, 'Hi'),
      note('n', 0, 0, 'Hi'),
      table('b', 0, 0),
      todo('d', 0, 0, 'Plan', [['a', false]]),
    ]);
    const changed = editor.setTextStyle({ align: 'right' }, ['t', 'n', 'b', 'd']);
    expect(changed).toEqual(['t', 'n', 'b']);
    for (const id of ['t', 'n', 'b'])
      expect(byId(editor, id)).toMatchObject({ style: { align: 'right' } });
    expect(byId(editor, 'd')).toMatchObject({ style: { align: 'left' } });
  });

  test('updateShapes aligns a label and sets its handwriting', () => {
    const editor = editorWith([labelled('r')]);
    editor.updateShapes({ align: 'left', natural: true }, ['r']);
    const el = byId(editor, 'r');
    expect(el.type === 'shape' && el.label?.style).toMatchObject({ align: 'left', natural: true });
    editor.updateShapes({ natural: false }, ['r']);
    const after = byId(editor, 'r');
    expect(after.type === 'shape' && after.label?.style.natural).toBeUndefined();
  });

  test('setHandwriting covers to-do lists, tables and shape labels', () => {
    const editor = editorWith([
      todo('d', 0, 0, 'Plan', [['a', false]]),
      table('b', 0, 0),
      labelled('r'),
      line('l', 0, 0, 50, 0),
    ]);
    expect(editor.setHandwriting(true, ['d', 'b', 'r', 'l'])).toBe(true);
    expect(byId(editor, 'd')).toMatchObject({ style: { natural: true } });
    expect(byId(editor, 'b')).toMatchObject({ style: { natural: true } });
    const r = byId(editor, 'r');
    expect(r.type === 'shape' && r.label?.style.natural).toBe(true);
  });
});

describe('tables', () => {
  test('setTableStyle colours grid and text together, and sets sloppiness, as one step', () => {
    const editor = editorWith([table('b', 0, 0)]);
    expect(editor.setTableStyle({ color: '#e5484d', strokeStyle: 'hand' }, ['b'])).toEqual(['b']);
    expect(byId(editor, 'b')).toMatchObject({
      stroke: '#e5484d',
      strokeStyle: 'hand',
      style: { color: '#e5484d' },
    });
    editor.undo();
    expect(byId(editor, 'b')).toMatchObject({ stroke: 'auto', strokeStyle: 'neat' });
    expect(editor.setTableStyle({ strokeStyle: 'wobbly' as never }, ['b'])).toEqual([]);
  });
});

describe('rotation', () => {
  test('rotateElements turns blocks by degrees; setElementRotation sets the angle', () => {
    const editor = editorWith([
      rect('r', 0, 0),
      textBox('t', 0, 0, 'Hi'),
      line('l', 0, 0, 50, 0),
      { ...rect('k', 0, 0), locked: true },
    ]);
    expect(editor.rotateElements(15, ['r', 't', 'l', 'k'])).toBe(true);
    expect(byId(editor, 'r').rotation).toBe(15);
    expect(byId(editor, 't').rotation).toBe(15);
    expect(byId(editor, 'l').rotation).toBe(0);
    expect(byId(editor, 'k').rotation).toBe(0);
    editor.rotateElements(170, ['r']);
    expect(byId(editor, 'r').rotation).toBe(-175);
    expect(editor.setElementRotation(0, ['r', 't'])).toBe(true);
    expect(byId(editor, 'r').rotation).toBe(0);
    expect(editor.setElementRotation(0, ['r'])).toBe(false);
  });
});

describe('align on the page', () => {
  test('a lone block on a page lines up with the page; loose on the canvas it stays', () => {
    const onPage = { ...rect('a', 100, 100, 100, 60), parentId: 'p1' };
    const editor = editorWith([onPage, rect('loose', 2000, 0)], [page]);
    expect(editor.alignElements('right', ['a'])).toBe(true);
    expect(byId(editor, 'a').x).toBe(700);
    editor.alignElements('middle', ['a']);
    expect(byId(editor, 'a').y).toBe(470);
    expect(editor.alignElements('left', ['loose'])).toBe(false);
  });
});

describe('to-do and checklists', () => {
  test('setTodoStyle sets a checklist check style on text boxes and notes too', () => {
    const editor = editorWith([textBox('t', 0, 0, '☐ milk'), note('n', 0, 0, '☐ eggs')]);
    expect(editor.setTodoStyle({ checkStyle: 'box' }, ['t', 'n'])).toBe(true);
    expect(byId(editor, 't')).toMatchObject({ checkStyle: 'box' });
    expect(byId(editor, 'n')).toMatchObject({ checkStyle: 'box' });
  });

  test("a to-do list's text highlight is set, drawn behind its lines, and taken off", () => {
    const editor = editorWith([todo('d', 0, 0, 'Plan', [['draft', false]])]);
    expect(editor.setTodoStyle({ highlight: '#fff3a3' }, ['d'])).toBe(true);
    const el = byId(editor, 'd');
    expect(el).toMatchObject({ style: { highlight: '#fff3a3' } });
    const svg = toSvgString(renderTodo(el as never, { idPrefix: 't' } as never));
    expect(svg.match(/data-highlight/g)?.length).toBe(2);
    expect(editor.setTodoStyle({ highlight: 'yellow' }, ['d'])).toBe(false);
    editor.setTodoStyle({ highlight: null }, ['d']);
    expect((byId(editor, 'd') as { style: object }).style).not.toHaveProperty('highlight');
  });
});

describe('natural handwriting is drawn', () => {
  const turned = (svg: string) => /<tspan[^>]* rotate="/.test(svg);
  const upright = (svg: string) => /<tspan[^>]* data-rotate="/.test(svg);

  test('in to-do lists, table cells and shape labels; upright at low detail', () => {
    const natural = { ...style, natural: true };
    const list = { ...todo('d', 0, 0, 'Plan', [['draft', false]]), style: natural };
    const grid = { ...table('b', 0, 0), style: natural };
    const shape = {
      ...labelled('r'),
      label: { ...labelled('r').label, style: { ...natural, align: 'center' as const } },
    };
    const full = { idPrefix: 't' } as never;
    const low = { idPrefix: 't', detail: 'low' } as never;
    expect(turned(toSvgString(renderTodo(list as never, full)))).toBe(true);
    expect(turned(toSvgString(renderTable(grid as never, full)))).toBe(true);
    expect(turned(toSvgString(renderShape(shape as never, full) as never))).toBe(true);
    expect(upright(toSvgString(renderTable(grid as never, low)))).toBe(true);
    expect(turned(toSvgString(renderTable(table('u', 0, 0) as never, full)))).toBe(false);
  });
});
