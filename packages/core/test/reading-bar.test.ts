import { describe, expect, test } from 'vitest';
import { standsAtSide } from '../src/ui/reading/side';

describe('where the reading bar stands', () => {
  test('at the side in a low, wide editor', () => {
    // Phones held sideways, in a browser and under Obsidian's bars.
    expect(standsAtSide({ width: 844, height: 390 })).toBe(true);
    expect(standsAtSide({ width: 772, height: 219 })).toBe(true);
  });

  test('at the bottom where there is height enough, or more height than width', () => {
    expect(standsAtSide({ width: 1280, height: 800 })).toBe(false);
    expect(standsAtSide({ width: 390, height: 844 })).toBe(false);
    expect(standsAtSide({ width: 844, height: 439 })).toBe(true);
    expect(standsAtSide({ width: 844, height: 440 })).toBe(false);
    expect(standsAtSide({ width: 360, height: 420 })).toBe(false);
    expect(standsAtSide({ width: 420, height: 420 })).toBe(false);
  });

  test('at the bottom where it would not fit standing up', () => {
    expect(standsAtSide({ width: 800, height: 184 })).toBe(true);
    expect(standsAtSide({ width: 800, height: 183 })).toBe(false);
    expect(standsAtSide({ width: 0, height: 0 })).toBe(false);
  });
});
