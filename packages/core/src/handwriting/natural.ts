// Natural handwriting (the spec's "Tulisan alami"): each letter leans a little, and the baseline
// rises and falls in a slow wave with a small wobble per letter, so typed text looks less like a
// computer font. Pure math: the same block draws the same letters on screen, in an SVG export and
// in Node, because the variation is seeded from the block's id and its words, never random.

import { seededRandom } from '../sketch/random';

/** Most a letter leans either way, degrees. */
export const NATURAL_TILT = 3;
/** Height of the baseline's slow wave, as a share of the font size. */
export const NATURAL_WAVE = 0.03;
/** Most a single letter wobbles off the wave, as a share of the font size. */
export const NATURAL_WOBBLE = 0.022;
/** How far along the wave each letter moves, radians (a wave every 14 letters or so). */
export const NATURAL_STEP = 0.45;

/** FNV-1a hash of `text`: the same 32-bit number for the same text in every engine. */
export function hashText(text: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * The seed of line `line` (its words `text`) of block `id`, as the prototype makes it: typing in
 * one line leaves the other lines' letters as they were.
 */
export function lineSeed(id: string, line: number, text: string): number {
  return (((hashText(text) ^ 0x5bd1e995) >>> 0) + line * 7919 + hashText(id)) >>> 0;
}

/** Per letter (code point) of a line: its lean in degrees and its baseline offset in px. */
export interface NaturalLetters {
  rotate: number[];
  offset: number[];
}

/** The lean and baseline offset of each letter of `text` drawn `size` px tall, from `seed`. */
export function naturalLetters(text: string, size: number, seed: number): NaturalLetters {
  const rand = seededRandom(seed);
  const jit = (amount: number) => (rand() * 2 - 1) * amount;
  const count = Array.from(text).length;
  const phase = rand() * Math.PI * 2;
  const rotate: number[] = [];
  const offset: number[] = [];
  for (let i = 0; i < count; i++) {
    const wave = NATURAL_WAVE * Math.sin(i * NATURAL_STEP + phase);
    offset.push(round(size * (wave + jit(NATURAL_WOBBLE))));
    rotate.push(round(jit(NATURAL_TILT)));
  }
  return { rotate, offset };
}

/**
 * SVG attributes that draw `text` naturally: `rotate` turns each letter, `dy` moves each letter's
 * baseline by the change in its offset (SVG adds each `dy` to the letters after it). Null for a
 * line with no letters.
 */
export function naturalAttrs(
  text: string,
  size: number,
  seed: number,
): { rotate: string; dy: string } | null {
  const { rotate, offset } = naturalLetters(text, size, seed);
  if (rotate.length === 0) return null;
  let previous = 0;
  const dy = offset.map((y) => {
    const step = round(y - previous);
    previous = y;
    return step;
  });
  return { rotate: rotate.join(' '), dy: dy.join(' ') };
}

function round(n: number): number {
  // No "-0" in attributes.
  return Math.round(n * 100) / 100 || 0;
}
