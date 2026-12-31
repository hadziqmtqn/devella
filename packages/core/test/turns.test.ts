import { describe, expect, test } from 'vitest';
import { takeTurns } from '../src/image/turns';

/** Work that ends when the test says so. */
function held() {
  let end: (result: { value: string } | { error: Error }) => void = () => {};
  const promise = new Promise<string>((resolve, reject) => {
    end = (result) => ('error' in result ? reject(result.error) : resolve(result.value));
  });
  return { promise, end: (result: Parameters<typeof end>[0]) => end(result) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('takeTurns', () => {
  test('a few at a time, the rest in the order they came; one that fails hands its turn on', async () => {
    const turn = takeTurns(2);
    const works = [held(), held(), held(), held()];
    const started: number[] = [];
    const results = works.map((work, i) =>
      turn(() => {
        started.push(i);
        return work.promise;
      }).catch((error: Error) => error.message),
    );
    // Those that need not wait start at once, not a turn later.
    expect(started).toEqual([0, 1]);
    works[1]?.end({ error: new Error('no') });
    await settle();
    expect(started).toEqual([0, 1, 2]);
    works[0]?.end({ value: 'a' });
    works[2]?.end({ value: 'c' });
    await settle();
    expect(started).toEqual([0, 1, 2, 3]);
    works[3]?.end({ value: 'd' });
    expect(await Promise.all(results)).toEqual(['a', 'no', 'c', 'd']);
  });

  test('work that throws at once does not keep its turn', async () => {
    const turn = takeTurns(1);
    const broken = turn(() => {
      throw new Error('no');
    });
    const next = turn(async () => 'next');
    await expect(broken).rejects.toThrow('no');
    expect(await next).toBe('next');
  });
});
