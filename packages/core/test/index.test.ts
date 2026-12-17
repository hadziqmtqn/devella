import { describe, expect, test } from 'vitest';
import pkg from '../package.json' with { type: 'json' };
import { createTranslator, SCHEMA_VERSION, shortcutGroups } from '../src/index';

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

  test('exports the keyboard shortcut list for documentation', () => {
    const t = createTranslator();
    const other = shortcutGroups(t, false);
    expect(other.map((group) => group.rows.length > 0)).toEqual([true, true, true, true]);
    const tools = other[0]?.rows ?? [];
    expect(tools).toContainEqual(
      expect.objectContaining({ keys: 'P', label: t('toolbar.tool.pen') }),
    );
    const undo = (groups: typeof other) =>
      groups.flatMap((group) => group.rows).find((row) => row.label === t('shortcuts.edit.undo'));
    expect(undo(other)?.keys).toBe('Ctrl + Z');
    expect(undo(shortcutGroups(t, true))?.keys).toBe('⌘ + Z');
  });
});
