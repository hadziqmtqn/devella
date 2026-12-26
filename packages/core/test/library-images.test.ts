import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { nextFrame, TileImages } from '../src/ui/library/images';

// The Library's pictures (#312): drawn in short turns, in the order of the tiles; what a new
// search replaced is not drawn; what was drawn is used again.

/** What drawing one picture takes on the clock, ms: three to a turn. */
const COST = 10;
let cost = COST;

let now = 0;
/** The sources drawn, in order. */
let drawn: string[] = [];
/** Ends the pause the turns are in. */
let resume: () => void = () => {};

class FakeImage extends EventTarget {
  #src = '';
  get src() {
    return this.#src;
  }
  set src(value: string) {
    this.#src = value;
    now += cost;
    drawn.push(value);
  }
}
const doc = { createElement: () => new FakeImage() } as unknown as Document;

const make = () =>
  new TileImages(
    doc,
    () =>
      new Promise((resolve) => {
        resume = resolve;
      }),
  );
/** Lets what is ready to run do so. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const names = (n: number) => Array.from({ length: n }, (_, i) => `icon-${i}`);

beforeEach(() => {
  now = 0;
  cost = COST;
  drawn = [];
  resume = () => {};
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => vi.restoreAllMocks());

describe('the pictures of the Library', () => {
  test('are drawn in short turns, in order, until every one is there', async () => {
    const images = make();
    for (const name of names(8)) images.image(name);
    await settle();
    expect(drawn).toEqual(names(3));
    resume();
    await settle();
    expect(drawn).toEqual(names(6));
    resume();
    await settle();
    expect(drawn).toEqual(names(8));
  });

  test('are ten to a turn at most, where loading them takes no time on the clock', async () => {
    cost = 0;
    const images = make();
    for (const name of names(25)) images.image(name);
    await settle();
    expect(drawn).toEqual(names(10));
    resume();
    await settle();
    expect(drawn).toEqual(names(20));
    resume();
    await settle();
    expect(drawn).toEqual(names(25));
  });

  test('that still waited are not drawn once new tiles replace them', async () => {
    const images = make();
    for (const name of names(8)) images.image(name);
    await settle();
    images.renew();
    images.image('new');
    resume();
    await settle();
    expect(drawn).toEqual([...names(3), 'new']);
  });

  test('that were drawn are used again, each for one tile', async () => {
    const images = make();
    const before = names(2).map((name) => images.image(name));
    await settle();
    images.renew();
    expect(names(2).map((name) => images.image(name))).toEqual(before);
    const twin = images.image('icon-0');
    expect(twin).not.toBe(before[0]);
    await settle();
    expect(drawn).toEqual([...names(2), 'icon-0']);
    // Two tiles that look the same both keep theirs.
    images.renew();
    expect([images.image('icon-0'), images.image('icon-0')]).toEqual([before[0], twin]);
    await settle();
    expect(drawn).toHaveLength(3);
  });

  test('of an earlier search come back at once, 240 of them, the first rows first', async () => {
    cost = 0;
    const images = make();
    const all = async () => {
      for (let turns = 0; turns < 20; turns += 1) {
        await settle();
        resume();
      }
    };
    const first = names(200).map((name) => images.image(name));
    await all();
    images.renew();
    for (let i = 0; i < 100; i += 1) images.image(`found-${i}`);
    await all();
    images.renew();
    drawn = [];
    const again = names(200).map((name) => images.image(name));
    await all();
    // 300 were drawn: the last 60 of the older ones are gone.
    expect(drawn).toEqual(names(200).slice(140));
    expect(again.slice(0, 140)).toEqual(first.slice(0, 140));
  });

  test('that could not be loaded are tried again', async () => {
    const images = make();
    const [failed, kept] = names(2).map((name) => images.image(name));
    await settle();
    failed?.dispatchEvent(new Event('error'));
    images.renew();
    expect(images.image('icon-0')).not.toBe(failed);
    expect(images.image('icon-1')).toBe(kept);
    // Also when it fails after another search took its tile.
    images.renew();
    kept?.dispatchEvent(new Event('error'));
    expect(images.image('icon-1')).not.toBe(kept);
  });

  test('of a tile that is dragged are drawn at once', async () => {
    const images = make();
    const made = names(8).map((name) => images.image(name));
    await settle();
    expect(images.source(made[6] as HTMLImageElement)).toBe('icon-6');
    expect(images.source(made[0] as HTMLImageElement)).toBe('icon-0');
    expect(images.source(images.image(''))).toBe('');
    expect(drawn).toEqual([...names(3), 'icon-6']);
    resume();
    await settle();
    // Each once.
    expect(drawn).toEqual([...names(3), 'icon-6', 'icon-3', 'icon-4', 'icon-5']);
  });

  test('that were not drawn yet are asked for again', async () => {
    const images = make();
    for (const name of names(5)) images.image(name);
    await settle();
    images.renew();
    for (const name of names(5)) images.image(name);
    await settle();
    expect(drawn).toEqual(names(5));
  });

  test('wait while the panel is closed', async () => {
    const images = make();
    for (const name of names(8)) images.image(name);
    await settle();
    images.stop();
    resume();
    await settle();
    expect(drawn).toEqual(names(3));
  });

  test('go on in new tiles when a pause never ended (its window closed)', async () => {
    const images = make();
    for (const name of names(8)) images.image(name);
    await settle();
    images.renew();
    images.image('new');
    await settle();
    expect(drawn).toEqual([...names(3), 'new']);
  });

  test('go on in a window that has no frames (hidden, or closed)', async () => {
    const hidden = { requestAnimationFrame: () => 1 } as unknown as Window;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const paused = nextFrame(hidden);
      await vi.advanceTimersByTimeAsync(250);
      await paused;
      // A frame that comes ends the pause, and leaves no timer.
      let frame = () => {};
      const win = {
        requestAnimationFrame: (run: () => void) => {
          frame = run;
          return 1;
        },
      } as unknown as Window;
      const short = nextFrame(win);
      frame();
      await short;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test('of a tile without one are left empty', async () => {
    const images = make();
    images.image('');
    await settle();
    expect(drawn).toEqual([]);
  });
});
