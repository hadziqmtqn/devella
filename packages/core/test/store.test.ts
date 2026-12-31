import { describe, expect, test, vi } from 'vitest';
import {
  createDocumentStore,
  type Document,
  type DocumentStore,
  type Element,
  validateDocument,
} from '../src';
import { SettledChanges } from '../src/store/settled';
import { example, line, rect } from './fixtures';
import { doc, ids, saver } from './store-helpers';

const x = (store: DocumentStore, id: string) =>
  store.document.elements.find((el) => el.id === id)?.x;

describe('the document can only change through the store', () => {
  test('the document and everything in it is frozen', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    const d = store.document as Document;
    expect(() => {
      d.title = 'x';
    }).toThrow(TypeError);
    expect(() => {
      (d.elements[0] as Element).x = 5;
    }).toThrow(TypeError);
    expect(() => d.elements.push(rect('b', 0, 0))).toThrow(TypeError);
    expect(() => {
      d.viewport.zoom = 2;
    }).toThrow(TypeError);
  });

  test('the input document is copied, not frozen or kept', () => {
    const input = doc([rect('a', 0, 0)]);
    const store = createDocumentStore(input);
    expect(Object.isFrozen(input)).toBe(false);
    input.title = 'changed outside';
    expect(store.document.title).toBe(example.title);
  });

  test('elements handed to addElement are copied too', () => {
    const store = createDocumentStore(doc());
    const el = rect('a', 0, 0);
    store.change((d) => d.addElement(el));
    el.x = 99;
    expect(x(store, 'a')).toBe(0);
  });

  test('a recipe that throws leaves no trace', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    const before = store.document;
    expect(() =>
      store.change((d) => {
        d.updateElement('a', (el) => {
          el.x = 50;
        });
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(store.document).toBe(before);
    expect(store.canUndo).toBe(false);
  });

  test('changes, undo and redo cannot start inside a change', () => {
    const store = createDocumentStore(doc());
    expect(() => store.change(() => store.change(() => {}))).toThrow(/inside a change/);
    expect(() => store.change(() => store.undo())).toThrow(/inside a change/);
  });

  test('draft edits keep the document loadable', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    expect(() => store.change((d) => d.addElement(rect('a', 1, 1)))).toThrow(/exists/);
    expect(() =>
      store.change((d) => d.addElement({ ...rect('b', 0, 0), parentId: 'nope' })),
    ).toThrow(/sheet "nope"/);
    expect(() =>
      store.change((d) =>
        d.addElement({ ...line('l', 0, 0, 9, 9), endBinding: { elementId: 'gone' } }),
      ),
    ).toThrow(/attached to "gone"/);
    expect(() =>
      store.change((d) =>
        d.updateElement('a', (el) => {
          (el as { type: string }).type = 'note';
        }),
      ),
    ).toThrow(/id or type/);
    expect(store.canUndo).toBe(false);
  });

  test('every state the store produces passes validation', () => {
    const store = createDocumentStore(doc());
    store.change((d) => {
      d.addElement(rect('a', 0, 0));
      d.addElement(rect('b', 200, 0));
      d.addElement({
        ...line('l', 100, 30, 200, 30),
        startBinding: { elementId: 'a' },
        endBinding: { elementId: 'b' },
      });
      d.set('title', 'Renamed');
      d.setAsset({
        id: 'h1',
        kind: 'raster',
        mime: 'image/webp',
        width: 1,
        height: 1,
        bytes: 10,
        name: 'p.webp',
        store: 'local',
        ref: 'h1',
      });
    });
    expect(() => validateDocument(structuredClone(store.document))).not.toThrow();
    store.change((d) => d.removeElements(['a']));
    expect(() => validateDocument(structuredClone(store.document))).not.toThrow();
    store.undo();
    expect(() => validateDocument(structuredClone(store.document))).not.toThrow();
  });
});

describe('undo and redo', () => {
  test('each change is one step; a change that changes nothing is not a step', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    const events = saver(store);
    expect(
      store.change((d) =>
        d.updateElement('a', (el) => {
          el.x = 0;
        }),
      ),
    ).toBe(false);
    expect(store.change((d) => d.set('title', example.title))).toBe(false);
    expect(events.saved).toHaveLength(0);
    expect(store.canUndo).toBe(false);

    store.change((d) =>
      d.updateElement('a', (el) => {
        el.x = 10;
      }),
    );
    store.change((d) =>
      d.updateElement('a', (el) => {
        el.x = 20;
      }),
    );
    expect(store.undo()).toBe(true);
    expect(x(store, 'a')).toBe(10);
    expect(store.redo()).toBe(true);
    expect(x(store, 'a')).toBe(20);
    store.undo();
    store.undo();
    expect(x(store, 'a')).toBe(0);
    expect(store.undo()).toBe(false);
  });

  test('a new change after undo drops the redo steps', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    store.change((d) =>
      d.updateElement('a', (el) => {
        el.x = 10;
      }),
    );
    store.undo();
    expect(store.canRedo).toBe(true);
    store.change((d) =>
      d.updateElement('a', (el) => {
        el.y = 5;
      }),
    );
    expect(store.canRedo).toBe(false);
    expect(store.redo()).toBe(false);
  });

  test('the history keeps 150 steps', () => {
    const store = createDocumentStore(doc());
    for (let i = 1; i <= 200; i++) store.change((d) => d.set('title', `v${i}`));
    let undone = 0;
    while (store.undo()) undone++;
    expect(undone).toBe(150);
    expect(store.document.title).toBe('v50');
    for (let i = 0; i < 150; i++) store.redo();
    expect(store.document.title).toBe('v200');
  });

  test('the limit can be set', () => {
    const store = createDocumentStore(doc(), { historyLimit: 2 });
    for (let i = 1; i <= 5; i++) store.change((d) => d.set('title', `v${i}`));
    store.undo();
    store.undo();
    expect(store.undo()).toBe(false);
    expect(store.document.title).toBe('v3');
  });

  test('unchanged elements are shared between steps, not copied', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0), rect('b', 0, 0)]));
    const [a0, b0] = store.document.elements;
    store.change((d) =>
      d.updateElement('a', (el) => {
        el.x = 10;
      }),
    );
    const [a1, b1] = store.document.elements;
    expect(b1).toBe(b0);
    expect(a1).not.toBe(a0);
    expect(store.document.sheets).not.toBe(undefined);
    store.undo();
    expect(store.document.elements[0]).toBe(a0);
  });

  test('changes with the same key in a row are one step, like a drag', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    for (let i = 1; i <= 10; i++) {
      store.change(
        (d) =>
          d.updateElement('a', (el) => {
            el.x = i * 5;
          }),
        { key: 'drag' },
      );
    }
    expect(x(store, 'a')).toBe(50);
    store.undo();
    expect(x(store, 'a')).toBe(0);
    expect(store.canUndo).toBe(false);

    // Undo ends the run, and so does a change with another key.
    store.redo();
    store.change(
      (d) =>
        d.updateElement('a', (el) => {
          el.x = 60;
        }),
      { key: 'drag' },
    );
    store.change(
      (d) =>
        d.updateElement('a', (el) => {
          el.y = 1;
        }),
      { key: 'other' },
    );
    store.change(
      (d) =>
        d.updateElement('a', (el) => {
          el.x = 70;
        }),
      { key: 'drag' },
    );
    const steps = [];
    while (store.undo()) steps.push(x(store, 'a'));
    expect(steps).toEqual([60, 60, 50, 0]);
  });

  test('deleting a block deletes its lines, and one undo brings both back', () => {
    const store = createDocumentStore(
      doc([
        rect('a', 0, 0),
        rect('b', 300, 0),
        rect('c', 600, 0),
        {
          ...line('ab', 100, 30, 300, 30),
          startBinding: { elementId: 'a' },
          endBinding: { elementId: 'b' },
        },
        {
          ...line('bc', 400, 30, 600, 30),
          startBinding: { elementId: 'b' },
          endBinding: { elementId: 'c' },
        },
        { ...line('free', 0, 200, 50, 200) },
      ]),
    );
    let removed: string[] = [];
    store.change((d) => {
      removed = d.removeElements(['a', 'missing']);
    });
    expect(removed).toEqual(['a', 'ab']);
    expect(ids(store)).toEqual(['b', 'c', 'bc', 'free']);
    store.undo();
    expect(ids(store)).toEqual(['a', 'b', 'c', 'ab', 'bc', 'free']);
  });

  test('deleting a sheet deletes what is on it', () => {
    const store = createDocumentStore(
      doc([...(example.elements as Element[]), rect('loose', 0, 0)]),
    );
    store.change((d) => d.removeSheets(['sh_1']));
    expect(store.document.sheets).toEqual([]);
    expect(ids(store)).toEqual(['loose']);
    store.undo();
    expect(store.document.sheets.map((s) => s.id)).toEqual(['sh_1']);
    expect(ids(store)).toEqual(['el_1', 'el_2', 'loose']);
  });

  test('the viewport is saved but is not an undo step, and undo keeps it', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    const events = saver(store);
    store.change((d) =>
      d.updateElement('a', (el) => {
        el.x = 10;
      }),
    );
    store.setViewport({ x: 300, y: -40, zoom: 2 }, 'user');
    expect(events.last?.document.viewport).toEqual({ x: 300, y: -40, zoom: 2 });
    expect(events.last?.origin).toBe('user');
    store.undo();
    expect(x(store, 'a')).toBe(0);
    expect(store.document.viewport).toEqual({ x: 300, y: -40, zoom: 2 });
    expect(store.undo()).toBe(false);
  });
});

describe('change events', () => {
  test('carry the document, the origin and a rising version', () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    const events = saver(store);
    store.change(
      (d) =>
        d.updateElement('a', (el) => {
          el.x = 1;
        }),
      { origin: 'user' },
    );
    store.change((d) => d.set('title', 'T'));
    store.undo();
    store.redo();
    expect(events.saved.map((e) => [e.origin, e.version])).toEqual([
      ['user', 1],
      ['api', 2],
      ['undo', 3],
      ['undo', 4],
    ]);
    expect(events.last?.document).toBe(store.document);
    expect(store.version).toBe(4);
  });

  test('tell another document from a change to the one there is', () => {
    const store = createDocumentStore(doc());
    const events = saver(store);
    store.change((d) => d.set('title', 'T'));
    store.load(doc());
    store.setViewport({ x: 1, y: 0, zoom: 1 });
    expect(events.saved.map((e) => e.loaded)).toEqual([false, true, false]);
  });

  test('a listener that changes the document does not reorder what others see', () => {
    const store = createDocumentStore(doc());
    const seen: string[] = [];
    store.on('change', (e) => {
      if (e.document.title === 'first') store.change((d) => d.set('title', 'second'));
    });
    store.on('change', (e) => seen.push(e.document.title));
    store.change((d) => d.set('title', 'first'));
    expect(seen).toEqual(['first', 'second']);
  });

  test('a listener that throws does not stop the others; its error is still reported', () => {
    const later: (() => void)[] = [];
    const spy = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((fn) => {
      later.push(fn);
    });
    try {
      const store = createDocumentStore(doc());
      const seen = vi.fn();
      store.on('change', () => {
        throw new Error('listener failed');
      });
      store.on('change', seen);
      store.change((d) => d.set('title', 'x'));
      expect(seen).toHaveBeenCalledOnce();
      expect(later).toHaveLength(1);
      expect(() => later[0]?.()).toThrow('listener failed');
    } finally {
      spy.mockRestore();
    }
  });

  test('off() stops a listener', () => {
    const store = createDocumentStore(doc());
    const seen = vi.fn();
    const off = store.on('change', seen);
    off();
    store.change((d) => d.set('title', 'x'));
    expect(seen).not.toHaveBeenCalled();
  });
});

describe('sheet order', () => {
  test('setSheetOrder reorders the list and needs every sheet once', () => {
    const base = doc();
    const first = base.sheets[0] as Document['sheets'][number];
    base.sheets.push({ ...first, id: 'sh_2' });
    const store = createDocumentStore(base);
    expect(store.change((d) => d.setSheetOrder(['sh_2', 'sh_1']))).toBe(true);
    expect(store.document.sheets.map((s) => s.id)).toEqual(['sh_2', 'sh_1']);
    expect(store.change((d) => d.setSheetOrder(['sh_2', 'sh_1']))).toBe(false);
    for (const ids of [['sh_1'], ['sh_1', 'sh_1'], ['sh_1', 'nope'], ['sh_1', 'sh_2', 'sh_3']]) {
      expect(() => store.change((d) => d.setSheetOrder(ids))).toThrow(/exactly once/);
    }
  });
});

describe("settled changes (the editor's change event)", () => {
  test('one event per burst, delay ms after its last change, with that origin', () => {
    vi.useFakeTimers();
    try {
      const store = createDocumentStore(doc());
      const settled = new SettledChanges(store, 100);
      const events: { origin: string; same: boolean }[] = [];
      settled.on((event) =>
        events.push({ origin: event.origin, same: event.document === store.document }),
      );
      settled.changed('user');
      vi.advanceTimersByTime(60);
      settled.changed('api');
      vi.advanceTimersByTime(60);
      expect(events).toEqual([]);
      vi.advanceTimersByTime(40);
      expect(events).toEqual([{ origin: 'api', same: true }]);
    } finally {
      vi.useRealTimers();
    }
  });

  test('flush announces a waiting burst at once, and nothing when none waits', () => {
    const store = createDocumentStore(doc());
    const settled = new SettledChanges(store, 100);
    const origins: string[] = [];
    const off = settled.on((event) => origins.push(event.origin));
    settled.flush();
    settled.changed('undo');
    settled.flush();
    settled.flush();
    expect(origins).toEqual(['undo']);
    off();
    settled.changed('user');
    settled.flush();
    expect(origins).toEqual(['undo']);
  });
});
