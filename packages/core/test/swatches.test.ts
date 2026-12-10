import { describe, expect, test } from 'vitest';
import { FILL_SWATCHES, INK_NAMES, INK_SWATCHES } from '../src/color';

describe('preset swatches', () => {
  test('soft inks with a purple column, auto first', () => {
    expect(INK_SWATCHES).toEqual([
      'auto',
      '#f0666b',
      '#4cb48f',
      '#5a9de6',
      '#e8a93a',
      '#f2803d',
      '#9a86f2',
    ]);
  });

  test('every ink but auto has a name', () => {
    expect(INK_SWATCHES.slice(1).map((c) => INK_NAMES[c])).toEqual([
      'red',
      'green',
      'blue',
      'amber',
      'orange',
      'purple',
    ]);
  });

  test('fills line up under the inks: no fill, then one light tone per ink column', () => {
    expect(FILL_SWATCHES).toEqual([
      null,
      '#fde4ec',
      '#d5f1e7',
      '#dcecfb',
      '#fff2b8',
      '#ffe0cc',
      '#e8e2ff',
    ]);
    expect(FILL_SWATCHES.length).toBe(INK_SWATCHES.length);
  });
});
