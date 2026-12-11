// The built-in stickers (spec, "Stiker, tape penutup, dan pin"; art from the prototype): small
// vector drawings in a 100 × 100 box that a sticker element stretches to its size. Pure data.

import { num } from '../render/svg';

/** One path of a sticker: its fill, and its outline when it has one. */
export interface StickerPart {
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
}

const circle = (cx: number, cy: number, r: number) =>
  `M${num(cx - r)} ${num(cy)}a${num(r)} ${num(r)} 0 1 0 ${num(2 * r)} 0a${num(r)} ${num(r)} 0 1 0 ${num(-2 * r)} 0Z`;

function star(cx: number, cy: number, outer: number, inner: number, points: number): string {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 ? inner : outer;
    d += `${i ? 'L' : 'M'}${num(cx + r * Math.cos(a))} ${num(cy + r * Math.sin(a))}`;
  }
  return `${d}Z`;
}

const petals: StickerPart[] = [0, 1, 2, 3, 4].map((i) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
  return {
    d: circle(50 + 24 * Math.cos(a), 50 + 24 * Math.sin(a), 19),
    fill: '#f9a8c4',
    stroke: '#e57ea3',
    strokeWidth: 2.5,
  };
});

const rays = [0, 1, 2, 3, 4, 5, 6, 7]
  .map((i) => {
    const a = (i * Math.PI) / 4;
    const p = (r: number) => `${num(50 + r * Math.cos(a))} ${num(50 + r * Math.sin(a))}`;
    return `M${p(32)}L${p(44)}`;
  })
  .join('');

/** The built-in stickers by name, in the order the picker shows them. */
export const STICKER_ART: Readonly<Record<string, readonly StickerPart[]>> = Object.freeze({
  star: [{ d: star(50, 54, 44, 19, 5), fill: '#ffd166', stroke: '#e0a526', strokeWidth: 4 }],
  heart: [
    {
      d: 'M50 88C22 68 6 50 12 31 18 14 40 12 50 30 60 12 82 14 88 31 94 50 78 68 50 88Z',
      fill: '#ff7aa2',
      stroke: '#e0577f',
      strokeWidth: 4,
    },
  ],
  sparkle: [
    {
      d: 'M50 6C54 36 64 46 94 50 64 54 54 64 50 94 46 64 36 54 6 50 36 46 46 36 50 6Z',
      fill: '#ffcf4d',
      stroke: '#e6ad1f',
      strokeWidth: 3,
    },
    {
      d: 'M82 12C83 20 86 23 93 24 86 25 83 28 82 36 81 28 78 25 71 24 78 23 81 20 82 12Z',
      fill: '#ffcf4d',
    },
  ],
  check: [
    { d: circle(50, 50, 42), fill: '#2f9e6f' },
    { d: 'M30 51L44 65 71 36', stroke: '#ffffff', strokeWidth: 9 },
  ],
  flower: [
    ...petals,
    { d: circle(50, 50, 14), fill: '#ffd166', stroke: '#e0a526', strokeWidth: 2.5 },
  ],
  sun: [
    { d: rays, stroke: '#f4a62a', strokeWidth: 7 },
    { d: circle(50, 50, 22), fill: '#ffcf4d', stroke: '#f4a62a', strokeWidth: 4 },
  ],
  cloud: [
    {
      d: 'M27 74C10 74 8 52 23 47 21 29 43 22 51 35 58 19 83 22 82 42 97 43 97 70 81 74Z',
      fill: '#ffffff',
      stroke: '#7fb3e6',
      strokeWidth: 4,
    },
  ],
  smile: [
    { d: circle(50, 50, 42), fill: '#ffd166', stroke: '#e0a526', strokeWidth: 3.5 },
    { d: circle(36, 42, 5) + circle(64, 42, 5), fill: '#3a3542' },
    { d: 'M32 60C40 72 60 72 68 60', stroke: '#3a3542', strokeWidth: 5 },
  ],
  arrow: [
    { d: 'M12 72C28 34 60 26 84 40', stroke: '#2b2840', strokeWidth: 5 },
    { d: 'M68 28L86 41 69 54', stroke: '#2b2840', strokeWidth: 5 },
  ],
  bookmark: [{ d: 'M30 8H70V92L50 75 30 92Z', fill: '#e5484d', stroke: '#c13a3f', strokeWidth: 3 }],
  bolt: [
    { d: 'M58 6L22 56H46L40 94 78 40H54Z', fill: '#ffb703', stroke: '#e08e00', strokeWidth: 3.5 },
  ],
  coffee: [
    {
      d: 'M22 42H70V62C70 78 60 86 46 86 32 86 22 78 22 62Z',
      fill: '#c98f5a',
      stroke: '#8a5a32',
      strokeWidth: 3.5,
    },
    { d: 'M70 48C86 48 86 70 69 68', stroke: '#8a5a32', strokeWidth: 5 },
    { d: 'M36 32C32 26 40 22 36 14M50 32C46 26 54 22 50 14', stroke: '#b9a89a', strokeWidth: 3.5 },
  ],
});

/** The built-in stickers' names, in the picker's order. */
export const STICKER_NAMES: readonly string[] = Object.freeze(Object.keys(STICKER_ART));

/** Whether `name` is a built-in sticker. */
export function isStickerName(name: unknown): name is string {
  return typeof name === 'string' && Object.hasOwn(STICKER_ART, name);
}
