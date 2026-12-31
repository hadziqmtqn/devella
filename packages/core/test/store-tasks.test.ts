// Slow work in the document store's queue: `task`, `pending`, `started` and `idle`.

import { describe, expect, test } from 'vitest';
import { createDocumentStore } from '../src';
import { rect } from './fixtures';
import { doc, ids, saver } from './store-helpers';

/** A promise you resolve or reject from the outside, to control when a task finishes. */
function later<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('async work goes through the same queue', () => {
  test('a slow result is applied to the document as it is then, not as it was', async () => {
    const store = createDocumentStore(doc([rect('a', 0, 0)]));
    const slow = later<string>();
    const done = store.task(
      () => slow.promise,
      (d, color) =>
        d.updateElement('a', (el) => {
          (el as { stroke: string }).stroke = color;
        }),
    );
    store.change(
      (d) =>
        d.updateElement('a', (el) => {
          el.x = 80;
        }),
      { origin: 'user' },
    );
    slow.resolve('#ff0000');
    expect(await done).toBe(true);
    const a = store.document.elements[0];
    expect(a?.x).toBe(80); // the newer move survives
    expect(a?.type === 'shape' && a.stroke).toBe('#ff0000');
  });

  test('results are applied in the order the tasks started', async () => {
    const store = createDocumentStore(doc());
    const first = later<string>();
    const second = later<string>();
    const titles: string[] = [];
    store.on('change', (e) => titles.push(e.document.title));
    store.task(
      () => first.promise,
      (d, t) => d.set('title', t),
    );
    store.task(
      () => second.promise,
      (d, t) => d.set('title', t),
    );
    second.resolve('second');
    await new Promise((r) => setTimeout(r, 0));
    expect(titles).toEqual([]); // waits for the first task
    first.resolve('first');
    await store.idle();
    expect(titles).toEqual(['first', 'second']);
  });

  test('says how many were started: while anything is pending, the last one is', async () => {
    const store = createDocumentStore(doc());
    const first = later<string>();
    const second = later<string>();
    expect([store.started, store.pending]).toEqual([0, false]);
    const one = store.task(
      () => first.promise,
      () => {},
    );
    const two = store.task(
      () => second.promise,
      () => {},
    );
    expect([store.started, store.pending]).toEqual([2, true]);
    first.resolve('');
    await one;
    expect([store.started, store.pending]).toEqual([2, true]);
    second.reject(new Error('failed'));
    await expect(two).rejects.toThrow('failed');
    expect([store.started, store.pending]).toEqual([2, false]);
  });

  test('a late result after a quick undo leaves history and the saved document consistent', async () => {
    const store = createDocumentStore(doc());
    const events = saver(store);
    const hashing = later<string>();

    // Insert a block, start slow work for it, then undo before the work finishes.
    store.change((d) => d.addElement(rect('img', 0, 0)), { origin: 'user', key: 'insert:img' });
    const done = store.task(
      () => hashing.promise,
      (d, hash) =>
        d.updateElement('img', (el) => {
          (el as { stroke: string }).stroke = hash;
        }),
      { key: 'insert:img' },
    );
    store.undo();
    hashing.resolve('#123456');

    expect(await done).toBe(false); // its block is gone, so the result changes nothing
    expect(ids(store)).toEqual([]);
    expect(events.last?.document).toBe(store.document);
    expect(events.last?.origin).toBe('undo');
    expect(store.canUndo).toBe(false);

    // Redo still has the insert, untouched by the late result.
    expect(store.redo()).toBe(true);
    expect(ids(store)).toEqual(['img']);
    expect(events.last?.document).toBe(store.document);
    store.undo();
    expect(events.last?.document).toBe(store.document);
  });

  test('a result that arrives in time joins the step that started it', async () => {
    const store = createDocumentStore(doc());
    const hashing = later<string>();
    store.change((d) => d.addElement(rect('img', 0, 0)), { key: 'insert:img' });
    const done = store.task(
      () => hashing.promise,
      (d, hash) =>
        d.updateElement('img', (el) => {
          (el as { stroke: string }).stroke = hash;
        }),
      { key: 'insert:img' },
    );
    hashing.resolve('#123456');
    expect(await done).toBe(true);
    store.undo(); // one undo removes the block and its result together
    expect(ids(store)).toEqual([]);
    expect(store.canUndo).toBe(false);
  });

  test('with other changes in between, the result is its own step', async () => {
    const store = createDocumentStore(doc());
    const hashing = later<string>();
    store.change((d) => d.addElement(rect('img', 0, 0)), { key: 'insert:img' });
    const done = store.task(
      () => hashing.promise,
      (d, hash) =>
        d.updateElement('img', (el) => {
          (el as { stroke: string }).stroke = hash;
        }),
      { key: 'insert:img' },
    );
    store.change(
      (d) =>
        d.updateElement('img', (el) => {
          el.x = 40;
        }),
      { key: 'drag' },
    );
    hashing.resolve('#123456');
    await done;
    store.undo();
    const img = store.document.elements.find((el) => el.id === 'img');
    expect(img?.x).toBe(40);
    expect(img?.type === 'shape' && img.stroke).toBe('auto');
  });

  test('loading another document drops pending results and aborts their work', async () => {
    const store = createDocumentStore(doc());
    const slow = later<string>();
    let signal: AbortSignal | undefined;
    const done = store.task(
      (s) => {
        signal = s;
        return slow.promise;
      },
      (d, t) => d.set('title', t),
    );
    store.load({ ...doc(), title: 'Other notes' });
    expect(signal?.aborted).toBe(true);
    expect(store.canUndo).toBe(false);
    slow.resolve('stale');
    expect(await done).toBe(false);
    expect(store.document.title).toBe('Other notes');
  });

  test('a dropped one holds up nothing, however long its work goes on (#357)', async () => {
    const store = createDocumentStore(doc());
    const slow = [later<string>(), later<string>()];
    const dropped = slow.map((work) =>
      store.task(
        () => work.promise,
        (d, t) => d.set('title', t),
      ),
    );
    const idle = store.idle();
    store.load({ ...doc(), title: 'Other notes' });
    await idle;
    const titles: string[] = [];
    store.on('change', (e) => titles.push(e.document.title));
    const first = later<string>();
    const next = [first.promise, Promise.resolve('second')].map((work) =>
      store.task(
        () => work,
        (d, t) => d.set('title', t),
      ),
    );
    // What the dropped ones come to while others wait does not change their order.
    slow[0]?.resolve('stale');
    expect(await dropped[0]).toBe(false);
    expect(store.pending).toBe(true);
    first.resolve('first');
    expect(await Promise.all(next)).toEqual([true, true]);
    expect(titles).toEqual(['first', 'second']);
    slow[1]?.reject(new Error('timed out'));
    await expect(dropped[1]).rejects.toThrow('timed out');
    expect(store.document.title).toBe('second');
    expect(store.pending).toBe(false);
  });

  test('nor does one whose own work loads another document', async () => {
    const store = createDocumentStore(doc());
    const slow = later<string>();
    const dropped = store.task(
      () => {
        store.load({ ...doc(), title: 'Other notes' });
        return slow.promise;
      },
      (d, t) => d.set('title', t),
    );
    await store.idle();
    slow.resolve('stale');
    expect(await dropped).toBe(false);
    expect(store.document.title).toBe('Other notes');
  });

  test('what such a load starts in turn keeps its place in the queue', async () => {
    const store = createDocumentStore(doc());
    const titles: string[] = [];
    const nested = later<string>();
    const rename = (work: Promise<string>) =>
      store.task(
        () => work,
        (d, t) => d.set('title', t),
      );
    let started = false;
    store.on('change', ({ document }) => {
      titles.push(document.title);
      if (started) return;
      started = true;
      void rename(nested.promise);
    });
    const never = new Promise<string>(() => {});
    void store.task(
      () => {
        store.load({ ...doc(), title: 'Other notes' });
        return never;
      },
      (d, t) => d.set('title', t),
    );
    let idle = false;
    const done = store.idle().then(() => {
      idle = true;
    });
    const last = rename(Promise.resolve('last'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([idle, store.pending]).toEqual([false, true]);
    nested.resolve('nested');
    await done;
    expect(await last).toBe(true);
    expect(titles).toEqual(['Other notes', 'nested', 'last']);
    expect(store.pending).toBe(false);
  });

  test('a failed task rejects its own promise and the queue carries on', async () => {
    const store = createDocumentStore(doc());
    const failing = store.task(
      () => Promise.reject(new Error('decode failed')),
      (d) => d.set('title', 'never'),
    );
    const throwing = store.task(
      () => {
        throw new Error('sync failure');
      },
      (d) => d.set('title', 'never'),
    );
    const fine = store.task(
      () => Promise.resolve('ok'),
      (d, t) => d.set('title', t),
    );
    await expect(failing).rejects.toThrow('decode failed');
    await expect(throwing).rejects.toThrow('sync failure');
    expect(await fine).toBe(true);
    expect(store.document.title).toBe('ok');
  });

  test('a destroyed store ignores late results and refuses new work', async () => {
    const store = createDocumentStore(doc());
    const slow = later<string>();
    const done = store.task(
      () => slow.promise,
      (d, t) => d.set('title', t),
    );
    store.destroy();
    slow.resolve('late');
    expect(await done).toBe(false);
    expect(() => store.change((d) => d.set('title', 'x'))).toThrow(/destroyed/);
    expect(() => store.undo()).toThrow(/destroyed/);
  });
});
