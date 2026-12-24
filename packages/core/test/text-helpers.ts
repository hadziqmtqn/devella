// What the text editing's tests share: a document, a text box, and an editor mounted in a fake page
// with the pointer, the keys and the typing a person does there.

import { createEditor, type Document, type Editor, type Element, type TextElement } from '../src';
import {
  composeRich,
  type FakeElement,
  fakeContainer,
  richSurface,
  richWords,
  typeRich,
} from './fake-dom';
import { style } from './fixtures';

export function docWith(elements: Element[]): Document {
  return {
    schemaVersion: 2,
    id: 'doc_text',
    title: 'Text',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
}

export const hello = (extra: Partial<TextElement> = {}): TextElement => ({
  id: 'hello',
  type: 'text',
  parentId: null,
  x: 300,
  y: 300,
  rotation: 0,
  z: 0,
  locked: false,
  text: '**Hello**',
  style,
  width: 100,
  autoWidth: false,
  ...extra,
});

/** A mounted editor, and what a person does there. */
export interface TypingPage {
  editor: Editor;
  root: FakeElement;
  svg: FakeElement & Record<string, unknown>;
  click(x: number, y: number): void;
  doubleClick(x: number, y: number): void;
  drag(from: [number, number], to: [number, number]): void;
  /** Presses a key on the canvas. */
  key(k: string, extra?: Record<string, unknown>): { defaultPrevented: boolean };
  /** The rich text surface, where text boxes and notes are typed in. */
  area(): ReturnType<typeof richSurface>;
  /** Types in it (`typeRich`). */
  type(value: string): void;
  /** Leaves it in the middle of a word (`composeRich`). */
  compose(value: string): void;
  /** The words it shows. */
  words(): string;
  /** Presses a key in it. */
  areaKey(
    k: string,
    extra?: Record<string, unknown>,
  ): { stopped: boolean; defaultPrevented: boolean };
  elements(): ReturnType<Editor['getDocument']>['elements'];
  /** The last block. */
  added(): Element;
}

/** An editor whose canvas sits at the page's top-left corner, so screen = world at zoom 1. */
export function mount(initial: Element[] = []): TypingPage {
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
  const key = (k: string, extra: Record<string, unknown> = {}) =>
    root.dispatch({
      type: 'keydown',
      key: k,
      ...mouse,
      repeat: false,
      defaultPrevented: false,
      composedPath: () => [svg],
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    });
  const area = () => richSurface(root);
  const type = (value: string) => typeRich(area() as FakeElement, value);
  const compose = (value: string) => composeRich(area() as FakeElement, value);
  const words = () => richWords(area() as FakeElement);
  const areaKey = (k: string, extra: Record<string, unknown> = {}) => {
    const event = {
      type: 'keydown',
      key: k,
      ...mouse,
      isComposing: false,
      stopped: false,
      defaultPrevented: false,
      stopPropagation() {
        this.stopped = true;
      },
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    };
    return (area() as FakeElement).dispatch(event);
  };
  const elements = () => editor.getDocument().elements;
  const added = () => elements().at(-1) as Element;
  return {
    editor,
    root,
    svg,
    click,
    doubleClick,
    drag,
    key,
    area,
    type,
    compose,
    words,
    areaKey,
    elements,
    added,
  };
}
