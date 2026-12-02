import { describe, expect, test } from 'vitest';
import pkg from '../package.json' with { type: 'json' };
import { SCHEMA_VERSION } from '../src/index';

describe('@devella/core', () => {
  test('reads and writes schema version 2', () => {
    expect(SCHEMA_VERSION).toBe(2);
  });

  test('has no runtime dependencies besides perfect-freehand and rbush', () => {
    const allowed = new Set(['perfect-freehand', 'rbush']);
    const runtime = [
      ...Object.keys((pkg as { dependencies?: object }).dependencies ?? {}),
      ...Object.keys((pkg as { optionalDependencies?: object }).optionalDependencies ?? {}),
    ];
    expect(runtime.filter((name) => !allowed.has(name))).toEqual([]);
  });
});
