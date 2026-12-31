// An asset store behind a server the test plays, for the tests of stores a host wrote (#345).

import type { AssetStore } from '../src';

/** A server's store: `put` and `get` wait until `answer()` while `slow`, and fail while `down`. */
export interface ServerAssets {
  slow: boolean;
  down: boolean;
  /** The calls so far, in order. */
  readonly asked: string[];
  readonly store: AssetStore;
  /** How many calls wait for an answer. */
  waiting(): number;
  /** Answers the first `count` of them, or all. */
  answer(count?: number): void;
}

export function serverAssets(): ServerAssets {
  const files = new Map<string, Blob>();
  const held: (() => void)[] = [];
  const turn = async () => {
    if (server.slow) await new Promise<void>((resolve) => held.push(resolve));
    if (server.down) throw new Error('503');
  };
  const server: ServerAssets = {
    slow: false,
    down: false,
    asked: [],
    waiting: () => held.length,
    answer(count = held.length) {
      for (const go of held.splice(0, count)) go();
    },
    store: {
      kind: 'proxy',
      async put(file, { hash }) {
        server.asked.push(`put ${hash.slice(0, 4)}`);
        await turn();
        files.set(`ws/${hash}`, file);
        return `ws/${hash}`;
      },
      async get(ref) {
        server.asked.push(`get ${ref}`);
        await turn();
        return files.get(ref) ?? null;
      },
    },
  };
  return server;
}
