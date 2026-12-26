import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TileImages } from '../src/ui/library/images';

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

const doc = {
  createElement: () => ({
    set src(value: string) {
      now += cost;
      drawn.push(value);
    },
  }),
} as unknown as Document;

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
    expect(images.image('icon-0')).not.toBe(before[0]);
    await settle();
    expect(drawn).toEqual([...names(2), 'icon-0']);
  });

  test('of an earlier search come back at once, the newest 240 of them', async () => {
    cost = 0; // One turn draws them all.
    const images = make();
    const first = names(200).map((name) => images.image(name));
    await settle();
    images.renew();
    for (let i = 0; i < 100; i += 1) images.image(`found-${i}`);
    await settle();
    images.renew();
    drawn = [];
    const again = names(200).map((name) => images.image(name));
    await settle();
    // 300 were drawn: the 60 oldest are gone.
    expect(drawn).toEqual(names(60));
    expect(again.slice(60)).toEqual(first.slice(60));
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

  test('of a tile without one are left empty', async () => {
    const images = make();
    images.image('');
    await settle();
    expect(drawn).toEqual([]);
  });
});
