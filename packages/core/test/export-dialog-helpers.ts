// What the tests of the export dialog share: the dialog, open in a page that keeps the files behind its
// blob URLs. They use fake timers.

import { type MockInstance, vi } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  type Document,
  type Editor,
  type EditorOptions,
} from '../src';
import { FakeDocument, type FakeElement, FakeEventTarget } from './fake-dom';
import { rect } from './fixtures';

export const PAGE = {
  id: 'p1',
  name: 'Page 1',
  x: 0,
  y: 0,
  width: 400,
  height: 300,
  paper: { color: '#fffdf9', template: 'lined', spacing: 32, lineColor: '#d8d4e8' },
  order: 0,
} as const;

export type Part = FakeElement & { hidden: boolean; className: string; src?: string };

/** The dialog, as a test uses it. */
export interface OpenDialog {
  editor: Editor;
  /** The editor's `export()`, which gives a file at once. */
  made: MockInstance<Editor['export']>;
  /** What is behind the page's blob URLs. */
  files: Map<string, Blob>;
  image: Part;
  cancel: Part;
  /** Presses the button with that class. */
  press(name: string): void;
  choose(row: string, value: string): void;
  /** What a host does to open it. */
  ask(detail: object): void;
  isOpen(): boolean;
  busy(): boolean;
  status(): string | null;
  /** The message beside the dialog, which is there without it. */
  toast(): string | null;
  /** The file the preview shows. */
  shown(): Blob | undefined;
}

/** The dialog, open on a 400 × 300 page, in a page that keeps the files behind its blob URLs. */
export function openDialog(options: EditorOptions = {}): OpenDialog {
  const doc = new FakeDocument();
  const files = new Map<string, Blob>();
  let urls = 0;
  doc.defaultView = Object.assign(new FakeEventTarget(), {
    document: doc,
    URL: {
      createObjectURL: (file: Blob) => {
        urls += 1;
        files.set(`blob:${urls}`, file);
        return `blob:${urls}`;
      },
      revokeObjectURL: (href: string) => void files.delete(href),
    },
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (id: number) => clearTimeout(id),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({ position: 'relative', backgroundColor: '' }),
  });
  Object.assign(doc, { body: doc.createElement('body') });
  const root = doc.createElement('div');
  const editor = createEditor(root as unknown as HTMLElement, {
    document: {
      ...createEmptyDocument('Trip notes'),
      sheets: [PAGE],
      elements: [{ ...rect('a', 40, 40, 100, 50), parentId: 'p1' }],
    },
    fileSaver: () => {},
    ...options,
  });
  // Node cannot draw a picture.
  const made = vi.spyOn(editor, 'export').mockResolvedValue(new File(['png'], 'trip-notes.png'));

  const part = (name: string) =>
    root.descendants().find((el) => (el as Part).className === name) as Part;
  // What opening it asks of the browser: where the focus goes.
  Object.assign(root.find('data-row', 'scope')[0] as object, { querySelector: () => null });
  Object.assign(part('devella-export-go'), { focus() {} });
  const press = (name: string) => part(name).dispatch({ type: 'click' });
  press('devella-export-button');
  const image = part('devella-export-preview').children[0] as Part;
  return {
    editor,
    made,
    files,
    image,
    press,
    choose(row, value) {
      const section = root.find('data-row', row)[0] as FakeElement;
      section.find('data-value', value)[0]?.dispatch({ type: 'click' });
    },
    ask: (detail) => void root.dispatch({ type: 'devella-export', detail }),
    cancel: part('devella-export-cancel'),
    isOpen: () => !part('devella-export-backdrop').hidden,
    busy: () => part('devella-export-go').getAttribute('aria-disabled') === 'true',
    status: () => part('devella-export-status').textContent,
    toast: () => part('devella-toast').textContent,
    shown: () => files.get(image.src ?? ''),
  };
}

export const plain = (doc: unknown): Document => JSON.parse(JSON.stringify(doc));
/** The words of what `page` shows. */
export const shows = async (page: OpenDialog): Promise<string> =>
  (await page.shown()?.text()) ?? '';
