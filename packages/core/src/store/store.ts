import type { Document } from '../model';
import { DocumentDraft, type Draft } from './draft';
import { deepFreeze, type Frozen } from './freeze';

/** Who made a change. Undo and redo both report `undo`. */
export type ChangeOrigin = 'user' | 'api' | 'undo';

export interface ChangeOptions {
  /** Default `api`. */
  origin?: 'user' | 'api';
  /**
   * Changes in a row with the same key become one undo step: the moves of one drag, the keystrokes
   * of one edit, or a slow result folded into the action that started it. Undo, redo or a change
   * with another key ends the run.
   */
  key?: string;
}

export interface ChangeEvent {
  document: Frozen<Document>;
  origin: ChangeOrigin;
  /** Goes up by one with every change event, so a saver can drop a stale write. */
  version: number;
}

export interface StoreOptions {
  /** Undo steps kept. Default 150. */
  historyLimit?: number;
  /**
   * Runs on the draft after every change that changed something, before it is finished (part of
   * the same change and undo step), with the document as it was before; and on the document a
   * load or the store starts with, with null. For derived fields that follow other elements: the
   * editor keeps attached lines on their blocks with it.
   */
  normalize?: (draft: Draft, before: Frozen<Document> | null) => void;
}

/**
 * Holds the document and its undo history. Every change goes through it: `change` for work done
 * now, `task` for work that finishes later. The document it hands out is frozen.
 */
export interface DocumentStore {
  readonly document: Frozen<Document>;
  readonly version: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Runs `recipe` on a draft of the current document. Returns whether anything changed. */
  change(recipe: (draft: Draft) => void, options?: ChangeOptions): boolean;
  /**
   * Starts `work` now and queues its result. Results are applied one at a time, in the order the
   * tasks were started, each as a change to the document as it is then (never to the one the
   * task started from). Resolves to whether the result changed anything; false when `load` or
   * `destroy` came first, which also aborts `signal`.
   */
  task<T>(
    work: (signal: AbortSignal) => Promise<T>,
    apply: (draft: Draft, result: T) => void,
    options?: ChangeOptions,
  ): Promise<boolean>;
  /** Resolves when every task started so far has been applied or dropped. */
  idle(): Promise<void>;
  /**
   * The document and every version of it undo or redo can bring back (with repeats). What
   * a cleanup must keep: the files these versions show.
   */
  reachable(): Frozen<Document>[];
  /**
   * Takes back a run of same-key changes that is still open (the last undo step, and nothing has
   * ended it): the document goes back to how it was before the run and the step is gone, as if
   * it never happened. For a drag that is cancelled half-way. The viewport stays. Returns false,
   * changing nothing, when the last step is not an open run with `key`.
   */
  discard(key: string, origin?: 'user' | 'api'): boolean;
  undo(): boolean;
  redo(): boolean;
  /** Pan and zoom: saved with the document, but not an undo step, and kept by undo and redo. */
  setViewport(viewport: Document['viewport'], origin?: 'user' | 'api'): void;
  /** Replaces the document, clears the history and drops pending tasks. */
  load(document: Document, origin?: 'user' | 'api'): void;
  on(type: 'change', listener: (event: ChangeEvent) => void): () => void;
  /** Drops pending tasks and listeners. The store can't be used afterwards. */
  destroy(): void;
}

interface Step {
  before: Frozen<Document>;
  after: Frozen<Document>;
  key: string | undefined;
}

/** Takes a valid schema-2 document (see `loadDocument`); it is copied, not frozen in place. */
export function createDocumentStore(document: Document, options: StoreOptions = {}): DocumentStore {
  const limit = options.historyLimit ?? 150;
  const normalize = options.normalize;
  // A loaded document as the normalizer leaves it (no history step: nothing came before it).
  const loaded = (doc: Document): Frozen<Document> => {
    const frozen = deepFreeze(structuredClone(doc));
    if (!normalize) return frozen;
    const draft = new DocumentDraft(frozen);
    normalize(draft, null);
    return draft.finish() ?? frozen;
  };
  let current = loaded(document);
  let version = 0;
  let past: Step[] = [];
  let future: Step[] = [];
  // The step the last change wrote to, while a run of same-key changes can still extend it.
  let open: Step | null = null;
  let busy = false;
  let destroyed = false;
  let queue: Promise<unknown> = Promise.resolve();
  const tasks = new Set<AbortController>();
  const listeners = new Set<(event: ChangeEvent) => void>();
  const outbox: ChangeEvent[] = [];
  let emitting = false;

  function emit(origin: ChangeOrigin): void {
    version += 1;
    outbox.push({ document: current, origin, version });
    if (emitting) return; // a listener changed the document: deliver in order after this one
    emitting = true;
    try {
      for (let event = outbox.shift(); event; event = outbox.shift()) {
        for (const listener of [...listeners]) {
          try {
            listener(event);
          } catch (error) {
            queueMicrotask(() => {
              throw error;
            });
          }
        }
      }
    } finally {
      emitting = false;
    }
  }

  function guard(action: string): void {
    if (destroyed) throw new Error(`Can't ${action}: the store is destroyed`);
    if (busy) throw new Error(`Can't ${action} inside a change`);
  }

  function withViewport(doc: Frozen<Document>): Frozen<Document> {
    if (doc.viewport === current.viewport) return doc;
    return deepFreeze({ ...doc, viewport: current.viewport } as Document);
  }

  function dropTasks(): void {
    for (const controller of tasks) controller.abort();
    tasks.clear();
  }

  const store: DocumentStore = {
    get document() {
      return current;
    },
    get version() {
      return version;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },

    change(recipe, { origin = 'api', key } = {}) {
      guard('change the document');
      const draft = new DocumentDraft(current);
      busy = true;
      try {
        recipe(draft);
        if (normalize && draft.finish()) normalize(draft, current);
      } finally {
        busy = false;
      }
      const next = draft.finish();
      if (!next) return false;

      if (key !== undefined && open?.key === key) {
        open.after = next;
      } else {
        open = { before: current, after: next, key };
        past.push(open);
        if (past.length > limit) past = past.slice(past.length - limit);
      }
      future = [];
      current = next;
      emit(origin);
      return true;
    },

    task(work, apply, options) {
      guard('start a task');
      const controller = new AbortController();
      tasks.add(controller);
      let result: Promise<Awaited<ReturnType<typeof work>>>;
      try {
        result = Promise.resolve(work(controller.signal));
      } catch (error) {
        result = Promise.reject(error);
      }
      result.catch(() => {}); // rejections are reported when the queue reaches this task

      const applied = queue.then(async () => {
        try {
          const value = await result;
          if (controller.signal.aborted) return false;
          return store.change((draft) => apply(draft, value), options);
        } finally {
          tasks.delete(controller);
        }
      });
      queue = applied.catch(() => {});
      return applied;
    },

    idle() {
      return queue.then(() => {});
    },

    reachable() {
      const docs = [current];
      for (const step of [...past, ...future]) docs.push(step.before, step.after);
      return docs;
    },

    discard(key, origin = 'api') {
      guard('discard changes');
      if (!open || open.key !== key || past.at(-1) !== open) return false;
      past.pop();
      current = withViewport(open.before);
      open = null;
      emit(origin);
      return true;
    },

    undo() {
      guard('undo');
      const step = past.pop();
      if (!step) return false;
      future.push(step);
      open = null;
      current = withViewport(step.before);
      emit('undo');
      return true;
    },

    redo() {
      guard('redo');
      const step = future.pop();
      if (!step) return false;
      past.push(step);
      open = null;
      current = withViewport(step.after);
      emit('undo');
      return true;
    },

    setViewport(viewport, origin = 'api') {
      guard('set the viewport');
      const { x, y, zoom } = viewport;
      const now = current.viewport;
      if (now.x === x && now.y === y && now.zoom === zoom) return;
      current = deepFreeze({ ...current, viewport: { x, y, zoom } } as Document);
      emit(origin);
    },

    load(document, origin = 'api') {
      guard('load a document');
      dropTasks();
      current = loaded(document);
      past = [];
      future = [];
      open = null;
      emit(origin);
    },

    on(_type, listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    destroy() {
      dropTasks();
      listeners.clear();
      destroyed = true;
    },
  };
  return store;
}
