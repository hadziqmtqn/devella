import { createEmptyDocument, type Document, type Frozen, loadDocument } from '@devella/core';
import { describe, expect, test } from 'vitest';
import { Autosave, type AutosaveStep, corruptKey } from '../src/autosave/autosave';
import type { DocumentStorage } from '../src/autosave/indexeddb';
import { createSaveQueue } from '../src/autosave/queue';

/** A promise with its resolve and reject, for writes and reads the test finishes by hand. */
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// Autosave only compares documents by reference, so a shallow freeze stands in for the store's.
const freeze = (d: Document) => Object.freeze(d) as Frozen<Document>;
const doc = (title: string): Frozen<Document> => freeze(createEmptyDocument(title));

describe('createSaveQueue', () => {
  test('writes one at a time and skips values replaced while a write is slow', async () => {
    const started: string[] = [];
    const writes: { resolve: () => void }[] = [];
    const queue = createSaveQueue<string>(
      (value) => {
        started.push(value);
        const d = deferred();
        writes.push(d);
        return d.promise;
      },
      () => {},
    );

    queue.save('a');
    await tick();
    expect(started).toEqual(['a']);

    // 'a' is still writing: these wait, and only the newest of them is written.
    queue.save('b');
    queue.save('c');
    queue.save('d');
    await tick();
    expect(started).toEqual(['a']);

    writes[0]?.resolve();
    await tick();
    expect(started).toEqual(['a', 'd']);

    writes[1]?.resolve();
    await queue.idle();
    expect(started).toEqual(['a', 'd']);
  });

  test('a slow write finishing last never leaves an older value stored', async () => {
    let stored = '';
    const delays: Record<string, number> = { old: 30, new: 0 };
    const queue = createSaveQueue<string>(
      (value) =>
        new Promise((resolve) =>
          setTimeout(() => {
            stored = value;
            resolve();
          }, delays[value]),
        ),
      () => {},
    );
    queue.save('old');
    await tick();
    queue.save('new');
    await queue.idle();
    expect(stored).toBe('new');
  });

  test('a failed write is reported and later writes still run', async () => {
    const errors: unknown[] = [];
    const written: string[] = [];
    const queue = createSaveQueue<string>(
      async (value) => {
        if (value === 'bad') throw new Error('quota');
        written.push(value);
      },
      (error, value) => errors.push([(error as Error).message, value]),
    );
    queue.save('bad');
    await queue.idle();
    queue.save('good');
    await queue.idle();
    expect(errors).toEqual([['quota', 'bad']]);
    expect(written).toEqual(['good']);
  });

  test('run() keeps its place in line between saves', async () => {
    const log: string[] = [];
    const queue = createSaveQueue<string>(
      async (value) => {
        log.push(`save ${value}`);
      },
      () => {},
    );
    const read = queue.run(async () => {
      log.push('read');
      return 42;
    });
    queue.save('x');
    expect(await read).toBe(42);
    await queue.idle();
    expect(log).toEqual(['read', 'save x']);
    await expect(queue.run(() => Promise.reject(new Error('nope')))).rejects.toThrow('nope');
    queue.save('y');
    await queue.idle();
    expect(log).toEqual(['read', 'save x', 'save y']);
  });
});

/** In-memory storage whose reads can be held back. */
function memoryStorage(initial: Record<string, unknown> = {}) {
  const data = new Map(Object.entries(initial));
  let gate: Promise<void> | null = null;
  const storage: DocumentStorage = {
    async get(key) {
      if (gate) await gate;
      return structuredClone(data.get(key));
    },
    async set(key, value) {
      data.set(key, structuredClone(value));
    },
  };
  return {
    storage,
    data,
    holdReads() {
      const d = deferred();
      gate = d.promise;
      return () => {
        gate = null;
        d.resolve();
      };
    },
  };
}

function setup(initial: Record<string, unknown> = {}) {
  const memory = memoryStorage(initial);
  let shown: Frozen<Document> = doc('Untitled');
  const events: string[] = [];
  const errors: [unknown, AutosaveStep][] = [];
  const autosave = new Autosave({
    key: 'notes',
    storage: memory.storage,
    load(input) {
      shown = freeze(loadDocument(input));
      return shown;
    },
    onRestore: (d) => events.push(`restore ${d.title}`),
    onSave: (d) => events.push(`save ${d.title}`),
    onError: (error, step) => errors.push([error, step]),
  });
  return { ...memory, autosave, events, errors, shown: () => shown };
}

describe('Autosave', () => {
  test('restores the stored document and does not write it straight back', async () => {
    const t = setup({ notes: { document: doc('Saved'), savedAt: 1 } });
    expect(await t.autosave.restore()).toBe(true);
    expect(t.shown().title).toBe('Saved');
    // The editor then reports the load as a change; the same document is not saved again.
    t.autosave.change(t.shown());
    await t.autosave.idle();
    expect(t.events).toEqual(['restore Saved']);
  });

  test('nothing stored: the shown document stays', async () => {
    const t = setup();
    expect(await t.autosave.restore()).toBe(true);
    expect(t.shown().title).toBe('Untitled');
    expect(t.events).toEqual([]);
  });

  test('saves each change as a record with the document', async () => {
    const t = setup();
    await t.autosave.restore();
    t.autosave.change(doc('One'));
    await t.autosave.idle();
    const record = t.data.get('notes') as { document: Document; savedAt: number };
    expect(record.document.title).toBe('One');
    expect(typeof record.savedAt).toBe('number');
    expect(t.events).toEqual(['save One']);
  });

  test('a change made while the restore is reading wins over the stored document', async () => {
    const t = setup({ notes: { document: doc('Saved'), savedAt: 1 } });
    const release = t.holdReads();
    const restoring = t.autosave.restore();
    t.autosave.change(doc('Typed'));
    release();
    expect(await restoring).toBe(true);
    await t.autosave.idle();
    expect(t.shown().title).toBe('Untitled');
    expect((t.data.get('notes') as { document: Document }).document.title).toBe('Typed');
  });

  test('a document the host sets while the restore is reading wins', async () => {
    const t = setup({ notes: { document: doc('Saved'), savedAt: 1 } });
    const release = t.holdReads();
    const restoring = t.autosave.restore();
    t.autosave.supersede();
    release();
    expect(await restoring).toBe(true);
    expect(t.shown().title).toBe('Untitled');
    expect(t.events).toEqual([]);
  });

  test('disposed while reading: nothing is shown and the restore can be tried again', async () => {
    const t = setup({ notes: { document: doc('Saved'), savedAt: 1 } });
    const release = t.holdReads();
    const restoring = t.autosave.restore();
    t.autosave.dispose();
    release();
    expect(await restoring).toBe(false);
    expect(t.shown().title).toBe('Untitled');
  });

  test('a corrupt record is reported and kept aside, and the shown document stays', async () => {
    const bad = { document: { ...doc('Broken'), schemaVersion: 99 }, savedAt: 1 };
    const t = setup({ notes: bad });
    expect(await t.autosave.restore()).toBe(true);
    await t.autosave.idle();
    expect(t.shown().title).toBe('Untitled');
    expect(t.errors.map(([e, step]) => [(e as Error).name, step])).toEqual([
      ['DocumentError', 'restore'],
    ]);
    expect(t.data.get(corruptKey('notes'))).toEqual(bad);

    // The next save replaces the record; the copy stays.
    t.autosave.change(doc('Fresh'));
    await t.autosave.idle();
    expect((t.data.get('notes') as { document: Document }).document.title).toBe('Fresh');
    expect(t.data.get(corruptKey('notes'))).toEqual(bad);
  });

  test('a record without a document is treated as corrupt', async () => {
    const t = setup({ notes: 'not a record' });
    await t.autosave.restore();
    await t.autosave.idle();
    expect(t.errors.map(([e, step]) => [(e as Error).name, step])).toEqual([
      ['TypeError', 'restore'],
    ]);
    expect(t.data.get(corruptKey('notes'))).toBe('not a record');
  });

  test('a failed read is reported, and saving still works', async () => {
    const t = setup();
    t.storage.get = () => Promise.reject(new Error('blocked'));
    expect(await t.autosave.restore()).toBe(true);
    expect(t.errors.map(([e, step]) => [(e as Error).message, step])).toEqual([
      ['blocked', 'restore'],
    ]);
    t.autosave.change(doc('Kept'));
    await t.autosave.idle();
    expect(t.events).toEqual(['save Kept']);
  });

  test('after dispose, changes are ignored but queued writes finish', async () => {
    const t = setup();
    t.autosave.change(doc('Last'));
    t.autosave.dispose();
    t.autosave.change(doc('Ignored'));
    await t.autosave.idle();
    expect(t.events).toEqual(['save Last']);
  });
});
