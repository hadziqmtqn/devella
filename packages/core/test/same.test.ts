// Whether two values hold the same data: what the store takes for "nothing changed".

import { expect, test } from 'vitest';
import { same } from '../src/store/same';

test.each<[string, unknown, unknown]>([
  ['the same words', 'a', 'a'],
  ['another order of the properties', { a: 1, b: { c: [2, 3] } }, { b: { c: [2, 3] }, a: 1 }],
  ['an undefined property and a missing one', { a: 1, b: undefined }, { a: 1 }],
  ['copies of the same lists', [[0, 1], [{ x: 2 }]], [[0, 1], [{ x: 2 }]]],
])('the same: %s', (_, a, b) => {
  expect(same(a, b)).toBe(true);
  expect(same(b, a)).toBe(true);
});

test.each<[string, unknown, unknown]>([
  ['another number', 1, 2],
  ['numbers a rounding error apart', { x: 0.3 }, { x: 0.1 + 0.2 }],
  ['a number and its digits', 1, '1'],
  ['null and a missing property', { a: null }, {}],
  ['null and an empty object', null, {}],
  ['an empty list and an empty object', [], {}],
  ['a list that goes on', [1, 2], [1, 2, 3]],
  ['another order of a list', [1, 2], [2, 1]],
  ['one property more', { a: 1 }, { a: 1, b: 2 }],
  ['another property with the same value', { a: 1 }, { b: 1 }],
  ['a change further down', { a: { b: [{ c: 1 }] } }, { a: { b: [{ c: 2 }] } }],
  ['a property that every object inherits', {}, { toString: 'a' }],
])('not the same: %s', (_, a, b) => {
  expect(same(a, b)).toBe(false);
  expect(same(b, a)).toBe(false);
});

test('numbers at most the tolerance apart are the same, wherever they are', () => {
  const at = (x: number) => ({ list: [{ x }] });
  expect(same(at(0.3), at(0.1 + 0.2), 1e-6)).toBe(true);
  expect(same(at(1), at(1.00001), 1e-6)).toBe(false);
  expect(same(1, '1', 1e-6)).toBe(false);
});
