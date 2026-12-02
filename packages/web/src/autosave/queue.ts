/**
 * Runs storage work one job at a time, in the order it was queued. Saves are coalesced: a save
 * that has not started yet takes the newest value instead of queuing another write, so a slow
 * write is followed by at most one more, holding the latest state.
 */
export interface SaveQueue<T> {
  /** Queues `value` to be written. Replaces the value of a save that is still waiting. */
  save(value: T): void;
  /** Queues `task` after everything queued so far. Its result or error goes to the caller. */
  run<R>(task: () => Promise<R>): Promise<R>;
  /** Resolves once every job queued so far has finished. */
  idle(): Promise<void>;
}

interface PendingSave<T> {
  version: number;
  value: T;
}

export function createSaveQueue<T>(
  write: (value: T) => Promise<void>,
  onError: (error: unknown, value: T) => void,
): SaveQueue<T> {
  let tail: Promise<unknown> = Promise.resolve();
  // Goes up with every save() call; a write older than the last one written is never started.
  let version = 0;
  let written = 0;
  let pending: PendingSave<T> | null = null;

  const enqueue = <R>(job: () => Promise<R>): Promise<R> => {
    const result = tail.then(job);
    tail = result.catch(() => {});
    return result;
  };

  return {
    save(value) {
      version += 1;
      if (pending) {
        pending.version = version;
        pending.value = value;
        return;
      }
      const job: PendingSave<T> = { version, value };
      pending = job;
      void enqueue(async () => {
        if (pending === job) pending = null;
        if (job.version <= written) return;
        written = job.version;
        try {
          await write(job.value);
        } catch (error) {
          onError(error, job.value);
        }
      });
    },
    run(task) {
      return enqueue(task);
    },
    idle() {
      return tail.then(() => {});
    },
  };
}
