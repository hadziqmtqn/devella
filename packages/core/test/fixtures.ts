import type {
  Document,
  Element,
  NoteElement,
  ShapeElement,
  TableElement,
  TextElement,
  TextStyle,
  TodoElement,
} from '../src/model';
import example from './fixtures/example-v2.json' with { type: 'json' };

export { example };

export const style: TextStyle = {
  font: 'Patrick Hand',
  fontSize: 20,
  color: 'auto',
  align: 'left',
  lineHeight: 1.3,
};

const common = { parentId: null, rotation: 0, z: 0, locked: false };

export function rect(id: string, x: number, y: number, width = 100, height = 60): ShapeElement {
  return {
    ...common,
    id,
    type: 'shape',
    shape: 'rect',
    x,
    y,
    width,
    height,
    stroke: 'auto',
    fill: null,
    strokeStyle: 'neat',
    wobble: 0,
    seed: 1,
  };
}

/** A two-column table with a header row and `bodyRows` rows under it. */
export function table(id: string, x: number, y: number, bodyRows = 2): TableElement {
  return {
    ...common,
    id,
    type: 'table',
    x,
    y,
    cells: [['Name', 'Type'], ...Array.from({ length: bodyRows }, (_, i) => [`col${i}`, 'int'])],
    colWidths: [120, 80],
    header: true,
    headerFill: '#e8f3ff',
    stroke: 'auto',
    strokeStyle: 'neat',
    seed: 3,
    style,
  };
}

/** A fixed-width text box. */
export function textBox(id: string, x: number, y: number, text: string, width = 200): TextElement {
  return { ...common, id, type: 'text', x, y, text, style, width, autoWidth: false };
}

/** A yellow sticky note. */
export function note(id: string, x: number, y: number, text: string, width = 200): NoteElement {
  return {
    ...common,
    id,
    type: 'note',
    x,
    y,
    text,
    style,
    width,
    minHeight: 100,
    color: '#fff3c4',
    padding: 14,
  };
}

/** A to-do list with `items` (text, done). */
export function todo(
  id: string,
  x: number,
  y: number,
  title: string,
  items: [string, boolean][],
): TodoElement {
  return {
    ...common,
    id,
    type: 'todo',
    x,
    y,
    title,
    items: items.map(([text, done]) => ({ text, done })),
    width: 280,
    color: '#ffffff',
    style,
  };
}

/** A line from (x1, y1) to (x2, y2). */
export function line(id: string, x1: number, y1: number, x2: number, y2: number): ShapeElement {
  return {
    ...common,
    id,
    type: 'shape',
    shape: 'arrow',
    x: x1,
    y: y1,
    width: x2 - x1,
    height: y2 - y1,
    stroke: 'auto',
    fill: null,
    strokeStyle: 'neat',
    wobble: 0,
    seed: 2,
  };
}

/** A schema-1 document: like v2, but without line bindings. */
export function v1Doc(elements: Element[], extra: Partial<Document> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    id: 'doc_v1',
    title: 'Old notes',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
    ...extra,
  };
}
