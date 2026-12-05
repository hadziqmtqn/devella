import { describe, expect, test } from 'vitest';
import { EDIT_SHORTCUTS, editAction, type KeyPress } from '../src/shortcuts/editing';
import { TOOL_SHORTCUTS } from '../src/shortcuts/tools';
import { SHORTCUTS } from '../src/ui/context-menu/shortcuts';

const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({
  key,
  code: `Key${key.toUpperCase()}`,
  ctrlKey: true,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...extra,
});

describe('the shortcut registry', () => {
  test('Ctrl/Cmd shortcuts map to their actions, modifiers matched exactly', () => {
    expect(editAction(press('c'))).toBe('copy');
    expect(editAction(press('x', { ctrlKey: false, metaKey: true }))).toBe('cut');
    expect(editAction(press('v'))).toBe('paste');
    expect(editAction(press('d'))).toBe('duplicate');
    expect(editAction(press('g'))).toBe('group');
    expect(editAction(press('G', { shiftKey: true }))).toBe('ungroup');
    expect(editAction(press('z'))).toBe('undo');
    expect(editAction(press('Z', { shiftKey: true }))).toBe('redo');
    // Option changes the letter on a Mac; the key's code decides.
    expect(editAction(press('ç', { altKey: true, code: 'KeyC' }))).toBe('copyStyle');
    expect(editAction(press('√', { altKey: true, code: 'KeyV' }))).toBe('pasteStyle');
    expect(editAction(press('c', { shiftKey: true }))).toBeUndefined();
    expect(editAction(press('d', { shiftKey: true }))).toBeUndefined();
    expect(editAction(press('c', { ctrlKey: false }))).toBeUndefined();
  });

  test('no clash: tool keys take no modifier, every Ctrl/Cmd shortcut does', () => {
    for (const s of Object.values(EDIT_SHORTCUTS)) {
      if (s.key.length === 1) expect(s.mod).toBe(true);
    }
    const combos = Object.values(EDIT_SHORTCUTS).map(
      (s) => `${s.mod}${s.shift}${s.alt}${s.key.toLowerCase()}`,
    );
    expect(new Set(combos).size).toBe(combos.length);
    // C and G alone pick the to-do list and table tools; with Ctrl/Cmd they copy and group.
    expect(TOOL_SHORTCUTS.c).toBe('todo');
    expect(TOOL_SHORTCUTS.g).toBe('table');
    expect(editAction(press('c'))).toBe('copy');
    expect(editAction(press('g'))).toBe('group');
  });

  test('the context menu shows the same shortcuts', () => {
    expect(SHORTCUTS.copy).toBe(EDIT_SHORTCUTS.copy);
    expect(SHORTCUTS.ungroup).toEqual({ key: 'G', mod: true, shift: true });
  });
});
