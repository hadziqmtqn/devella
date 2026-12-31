import type { Document } from '../model';
import { DocumentDraft, type Draft } from './draft';
import { deepFreeze, type Frozen } from './freeze';
import { same } from './same';

/** Who made a change. Undo and redo both report `undo`. */
export type ChangeOrigin = 'user' | 'api' | 'undo';

export interface ChangeOptions {
  /** Default `api`. */
  origin?: 'user' | 'api';
  /**
   * Changes in a row with the same key become one undo step: the moves of one drag, the keystrokes
   * of one edit, or a slow result folded into the action that started it. Undo, redo or a change
   * with another key ends the run. A run that is back where it began (a letter typed and deleted)
   * leaves no step, and what could be redone before it can be redone again.
   */
  key?: string;
}

export interface ChangeEvent {
  document: Frozen<Document>;
  origin: ChangeOrigin;
  /** Goes up by one with every change event, so a saver can drop a stale write. */
  version: number;
  /** Whether it is the result of a `task`, which may have been started a while ago. */
  late: boolean;
  /** Whether another document was loaded, rather than the one there was changed. */
  loaded: boolean;
}

export interface StoreOptions {
  /** Undo steps kept. Default 150. */
  historyLimit?: number;
  /**
   * Runs on the draft after every change that changed something, before it is finished (part of
   * the same change and undo step), with the document as it was before; and with null on the
   * document that the store, a load or a run of same-key changes starts with. For derived fields
   * that follow other elements: the editor keeps attached lines on their blocks with it.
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
  /** Whether `destroy` was called. For work that finishes later and is no `task`. */
  readonly destroyed: boolean;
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
  /** Whether a task was started whose result is not applied yet. */
  readonly pending: boolean;
  /**
   * How many tasks were started so far. Results are applied in that order, so while anything is
   * pending, the task started last is.
   */
  readonly started: number;
  /** Resolves when every task started so far has been applied or dropped, its work over or not. */
  idle(): Promise<void>;
  /**
   * The document and every version of it undo or redo can bring back (with repeats), also once an
   * open run is taken back. What a cleanup must keep: the files these versions show.
   */
  reachable(): Frozen<Document>[];
  /**
   * Takes back a run of same-key changes that is still open (the last undo step, and nothing has
   * ended it): the document goes back to how it was before the run and the step is gone, as if
   * it never happened; what could be redone before it can be redone again. For a drag that is
   * cancelled half-way. The viewport stays. Returns false, changing nothing, when the last step is
   * not an open run with `key`.
   */
  discard(key: string, origin?: 'user' | 'api'): boolean;
  /**
   * Whether what was done under `key` is still done: false when nothing was, and once it is
   * undone, taken back or cleared by a load. For an edit that ends, and has to know whether what
   * was made for it is still there.
   */
  hasStep(key: string): boolean;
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
  /** The key of the changes it is made of, if they had one. */
  key?: string;
}

/** Same-key changes in a row, while the next one can still join them. */
interface Run {
  /** The undo step they make together. */
  step: Step;
  /** The history from before them, for when nothing is left of them. */
  past: Step[];
  future: Step[];
}

/**
 * A run that ends less than this (a millionth of a pixel) from where it began is back there: a
 * block resized and back can be left with a rounding error.
 */
const ROUNDING = 1e-6;

/** Takes a valid schema-2 document (see `loadDocument`); it is copied, not frozen in place. */
export function createDocumentStore(document: Document, options: StoreOptions = {}): DocumentStore {
  const limit = options.historyLimit ?? 150;
  const normalize = options.normalize;
  // `doc` as the normalizer leaves it.
  const normalized = (doc: Frozen<Document>): Frozen<Document> => {
    if (!normalize) return doc;
    const draft = new DocumentDraft(doc);
    normalize(draft, null);
    return draft.finish() ?? doc;
  };
  const loaded = (doc: Document) => normalized(deepFreeze(structuredClone(doc)));
  let current = loaded(document);
  let version = 0;
  let past: Step[] = [];
  let future: Step[] = [];
  let open: Run | null = null;
  let busy = false;
  let destroyed = false;
  let queue: Promise<unknown> = Promise.resolve();
  const tasks = new Set<AbortController>();
  let started = 0;
  const listeners = new Set<(event: ChangeEvent) => void>();
  const outbox: ChangeEvent[] = [];
  let emitting = false;
  // The next change is the result of a task.
  let landing = false;

  function emit(origin: ChangeOrigin, { late = false, loaded = false } = {}): void {
    version += 1;
    outbox.push({ document: current, origin, version, late, loaded });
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

  // The document and its history as they were before `run`, except for the viewport.
  function takeBack(run: Run): void {
    current = withViewport(run.step.before);
    past = run.past;
    future = run.future;
    open = null;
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
    get destroyed() {
      return destroyed;
    },
    get pending() {
      return tasks.size > 0;
    },
    get started() {
      return started;
    },

    change(recipe, { origin = 'api', key } = {}) {
      guard('change the document');
      const late = landing;
      landing = false; // not for what a listener changes in turn
      const run = open?.step.key === key ? open : null;
      const previous = current;
      let before = current;
      const draft = new DocumentDraft(current);
      busy = true;
      try {
        recipe(draft);
        if (normalize && draft.finish()) {
          // A run starts from derived fields worked out anew, so that only its own changes tell its
          // end from its start: an attached line follows text, whose font may have loaded since.
          if (!run && key !== undefined) before = normalized(current);
          normalize(draft, before);
        }
      } finally {
        busy = false;
      }
      const next = draft.finish();
      if (!next) return false;

      if (run) {
        run.step.after = next;
      } else {
        const step = { before, after: next, key };
        open = key === undefined ? null : { step, past, future };
        past = [...past, step];
        if (past.length > limit) past = past.slice(past.length - limit);
        future = [];
      }
      current = next;
      if (open && same(withViewport(open.step.before), next, ROUNDING)) takeBack(open);
      if (current === previous) return false;
      emit(origin, { late });
      return true;
    },

    task(work, apply, options) {
      guard('start a task');
      const controller = new AbortController();
      tasks.add(controller);
      started += 1;
      // Heard from here on: `work` may load another document itself.
      const dropped = new Promise((done) => controller.signal.addEventListener('abort', done));
      let result: Promise<Awaited<ReturnType<typeof work>>>;
      try {
        result = Promise.resolve(work(controller.signal));
      } catch (error) {
        result = Promise.reject(error);
      }
      result.catch(() => {}); // rejections are reported when the queue reaches this task

      const turn = queue;
      const applied = turn.then(async () => {
        try {
          const value = await result;
          if (controller.signal.aborted) return false;
          landing = true;
          return store.change((draft) => apply(draft, value), options);
        } finally {
          landing = false;
          tasks.delete(controller);
        }
      });
      // The next task's turn. A dropped one gives up its own, since it is not applied however long
      // its work goes on; what is before it in the queue still goes first.
      queue = Promise.race([applied.catch(() => {}), dropped.then(() => turn)]);
      return applied;
    },

    idle() {
      return queue.then(() => {});
    },

    reachable() {
      const steps = new Set([...past, ...future, ...(open?.past ?? []), ...(open?.future ?? [])]);
      return [current, ...[...steps].flatMap((step) => [step.before, step.after])];
    },

    discard(key, origin = 'api') {
      guard('discard changes');
      if (open?.step.key !== key) return false;
      takeBack(open);
      emit(origin);
      return true;
    },

    hasStep(key) {
      return open?.step.key === key || past.some((step) => step.key === key);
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
      emit(origin, { loaded: true });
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
