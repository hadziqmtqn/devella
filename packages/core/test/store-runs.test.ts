// Runs of changes with the same key (the moves of one drag, the keystrokes of one edit) and the
// history around them: one undo step, or none when the run is taken back or ends where it began.

import { describe, expect, test } from 'vitest';
import {
  type ChangeEvent,
  createDocumentStore,
  type Document,
  type DocumentStore,
  type Element,
  type ShapeElement,
} from '../src';
import { example, line, rect } from './fixtures';

const doc = (elements: Element[]): Document => ({
  ...(structuredClone(example) as Document),
  elements,
});

const moveTo = (store: DocumentStore, x: number, key?: string) =>
  store.change(
    (d) => {
      d.updateElement('a', (el) => {
        el.x = x;
      });
    },
    { key },
  );

const x = (store: DocumentStore) => store.document.elements.find((el) => el.id === 'a')?.x;

/** A block at 0, and a new title that was undone: there is something to redo, nothing to undo. */
function undone(options?: Parameters<typeof createDocumentStore>[1]) {
  const store = createDocumentStore(doc([rect('a', 0, 0)]), options);
  store.change((d) => d.set('title', 'Redone'));
  store.undo();
  return store;
}

const history = (store: DocumentStore) => ({ undo: store.canUndo, redo: store.canRedo });

describe('discard', () => {
  test('takes back an open run without leaving an undo step', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    moveTo(store, 5, 'before');
    moveTo(store, 10, 'drag');
    moveTo(store, 20, 'drag');
    expect(store.discard('other')).toBe(false);
    expect(store.discard('drag')).toBe(true);
    expect(x(store)).toBe(5);
    expect(store.canRedo).toBe(false);
    expect(store.undo()).toBe(true);
    expect(x(store)).toBe(0);
    expect(store.undo()).toBe(false);
  });

  test('does nothing once the run has ended', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    moveTo(store, 10, 'drag');
    store.undo();
    store.redo();
    expect(store.discard('drag')).toBe(false);
    expect(x(store)).toBe(10);
  });

  test('brings back what could be redone before the run', () => {
    const store = undone();
    moveTo(store, 10, 'drag');
    moveTo(store, 20, 'drag');
    expect(history(store)).toEqual({ undo: true, redo: false });
    store.discard('drag');
    expect(history(store)).toEqual({ undo: false, redo: true });
    expect(store.redo()).toBe(true);
    expect(store.document.title).toBe('Redone');
    expect(x(store)).toBe(0);
  });

  test('does not bring back what an earlier change dropped', () => {
    const store = undone();
    moveTo(store, 5);
    moveTo(store, 10, 'drag');
    store.discard('drag');
    expect(history(store)).toEqual({ undo: true, redo: false });
  });
});

describe('a run that ends where it began', () => {
  test('leaves no step, and what could be redone stays', () => {
    const store = undone();
    const before = store.document;
    moveTo(store, 10, 'drag');
    moveTo(store, 0, 'drag');
    expect(history(store)).toEqual({ undo: false, redo: true });
    expect(store.document).toBe(before);
    store.redo();
    expect(store.document.title).toBe('Redone');
  });

  test('is still a change, so that a saver writes the document again', () => {
    const store = undone();
    const events: ChangeEvent[] = [];
    moveTo(store, 10, 'drag');
    store.on('change', (event) => events.push(event));
    expect(moveTo(store, 0, 'drag')).toBe(true);
    expect(events).toMatchObject([{ origin: 'api', version: store.version }]);
    expect(events[0]?.document).toBe(store.document);
    // Nothing more to take back.
    expect(store.discard('drag')).toBe(false);
  });

  test('is one step again when it goes on', () => {
    const store = undone();
    for (const at of [10, 0, 20, 30]) moveTo(store, at, 'drag');
    expect(history(store)).toEqual({ undo: true, redo: false });
    store.undo();
    expect(x(store)).toBe(0);
    expect(store.canUndo).toBe(false);
    store.redo();
    expect(x(store)).toBe(30);
  });

  // Typing a letter, changing the text size, deleting the letter: the deletion is a run of its
  // own, and taking that back would bring the letter back.
  test('is looked at by itself, not together with an earlier run of the same key', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    moveTo(store, 10, 'edit');
    store.change((d) => d.set('title', 'Between'));
    moveTo(store, 0, 'edit');
    expect(x(store)).toBe(0);
    // Back to where the second run began: only that one is gone.
    moveTo(store, 10, 'edit');
    const seen = [];
    do seen.push([x(store), store.document.title]);
    while (store.undo());
    expect(seen).toEqual([
      [10, 'Between'],
      [10, example.title],
      [0, example.title],
    ]);
  });

  test('without a key, going back is a step of its own', () => {
    const store = undone();
    moveTo(store, 10);
    moveTo(store, 0);
    expect(history(store)).toEqual({ undo: true, redo: false });
    store.undo();
    expect(x(store)).toBe(10);
  });

  test('takes no older step with it when the history is full', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]), { historyLimit: 2 });
    moveTo(store, 1);
    moveTo(store, 2);
    moveTo(store, 3, 'drag');
    moveTo(store, 2, 'drag');
    store.undo();
    store.undo();
    expect(x(store)).toBe(0);
  });

  test('keeps a pan or zoom made meanwhile', () => {
    const store = undone();
    moveTo(store, 10, 'drag');
    store.setViewport({ x: 300, y: -40, zoom: 2 });
    moveTo(store, 0, 'drag');
    expect(history(store)).toEqual({ undo: false, redo: true });
    expect(store.document.viewport).toEqual({ x: 300, y: -40, zoom: 2 });
  });

  // An attached line follows its text box, which is measured again once its font has loaded.
  test('is seen when what derived fields follow has changed since', () => {
    let measured = 100;
    let from: number | undefined;
    const store = createDocumentStore(doc([rect('a', 0, 0), line('l', 0, 0, 50, 0)]), {
      normalize(draft, before) {
        from = before?.elements.find((el) => el.id === 'a')?.x;
        const left = draft.element('a')?.x ?? 0;
        draft.updateElement('l', (el) => {
          el.x = left + measured;
        });
      },
    });
    const lineX = () => store.document.elements.find((el) => el.id === 'l')?.x;
    store.change((d) => d.set('title', 'Redone'));
    store.undo();
    measured = 120;
    moveTo(store, 10, 'drag');
    expect(lineX()).toBe(130);
    // The normalizer still learns what the change was: text on ruled paper needs that.
    expect(from).toBe(0);
    moveTo(store, 0, 'drag');
    expect(history(store)).toEqual({ undo: false, redo: true });
    expect(lineX()).toBe(120);
  });

  // A resize works positions out from the opposite corner, which can cost them their last digit.
  test('is seen past a rounding error, and leaves none', () => {
    const store = undone();
    moveTo(store, 10, 'drag');
    moveTo(store, 0.1 + 0.2 - 0.3, 'drag');
    expect(history(store)).toEqual({ undo: false, redo: true });
    expect(x(store)).toBe(0);
    // Without a key, a small change is a change.
    expect(moveTo(store, 1e-7)).toBe(true);
    expect(x(store)).toBe(1e-7);
  });

  test('is seen at its first change too, which then is none', () => {
    const store = undone();
    const events: ChangeEvent[] = [];
    store.on('change', (event) => events.push(event));
    expect(moveTo(store, 0.1 + 0.2 - 0.3, 'drag')).toBe(false);
    expect(history(store)).toEqual({ undo: false, redo: true });
    expect(x(store)).toBe(0);
    expect(events).toEqual([]);
  });

  test('is seen whatever the order of the properties', () => {
    const end = { elementId: 'a', row: 1 };
    const store = createDocumentStore(
      doc([rect('a', 0, 0), { ...line('l', 200, 0, 100, 30), endBinding: end }]),
    );
    const edit = (change: (el: ShapeElement) => void) =>
      store.change((d) => d.updateElement('l', (el) => change(el as ShapeElement)), { key: 'end' });
    // A line end that lets go of its block and is dropped on it again.
    edit((el) => {
      delete el.endBinding;
      el.label = undefined;
    });
    edit((el) => {
      delete el.label;
      el.endBinding = { row: 1, elementId: 'a' };
    });
    expect(store.canUndo).toBe(false);
  });
});

describe('hasStep', () => {
  test('tells whether what was done under a key is still done', () => {
    const store = undone();
    moveTo(store, 10, 'edit');
    expect(store.hasStep('edit')).toBe(true);
    expect(store.hasStep('other')).toBe(false);
    // Another step on top of it, and that one undone.
    store.change((d) => d.set('title', 'Between'));
    expect(store.hasStep('edit')).toBe(true);
    store.undo();
    expect(store.hasStep('edit')).toBe(true);
    store.undo();
    expect(store.hasStep('edit')).toBe(false);
    store.redo();
    expect(store.hasStep('edit')).toBe(true);
    store.load(structuredClone(store.document) as Document);
    expect(store.hasStep('edit')).toBe(false);
  });

  test('is false once a run is taken back, or back where it began', () => {
    const store = undone();
    moveTo(store, 10, 'edit');
    store.discard('edit');
    expect(store.hasStep('edit')).toBe(false);
    moveTo(store, 10, 'edit');
    moveTo(store, 0, 'edit');
    expect(store.hasStep('edit')).toBe(false);
  });
});

// The moves of a drag that change nothing (a table's column width, rounded) come one after another.
test('a change that alters nothing works no derived fields out', () => {
  let runs = 0;
  const store = createDocumentStore(doc([rect('a', 0, 0)]), {
    normalize: () => {
      runs += 1;
    },
  });
  runs = 0;
  expect(moveTo(store, 0, 'drag')).toBe(false);
  expect(moveTo(store, 0, 'drag')).toBe(false);
  expect(runs).toBe(0);
});

describe('reachable', () => {
  const titles = (store: DocumentStore) =>
    [...new Set(store.reachable().map((d) => d.title))].sort();

  test('has what comes back once an open run is taken back', () => {
    const store = undone();
    moveTo(store, 10, 'drag');
    expect(titles(store)).toEqual([example.title, 'Redone'].sort());
    // Another step ends the run: now it is gone for good.
    moveTo(store, 20);
    expect(titles(store)).toEqual([example.title]);
  });

  test('has the oldest step that a run pushed out of a full history', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]), { historyLimit: 1 });
    store.change((d) => d.set('title', 'New'));
    moveTo(store, 10, 'drag');
    expect(titles(store)).toEqual([example.title, 'New'].sort());
  });
});
