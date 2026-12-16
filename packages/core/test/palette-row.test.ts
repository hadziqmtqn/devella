import { describe, expect, test } from 'vitest';
import { PaletteMemory } from '../src/ui/settings-panel/palette/memory';
import { paletteOrder, ROW_MAX } from '../src/ui/settings-panel/palette/order';

const presets = ['#a00000', '#b00000', '#c00000', '#d00000', '#e00000', '#f00000'];
const base = { fixed: ['auto'], presets, current: 'auto', recents: [], favorites: [], open: false };

describe('palette order', () => {
  test('fixed, the custom colour in use, recents, favourites, presets; each once', () => {
    const order = paletteOrder({
      ...base,
      current: '#123456',
      recents: ['#B00000', '#222222'],
      favorites: ['#222222', '#333333'],
      open: true,
    });
    expect(order.swatches).toEqual([
      'auto',
      '#123456',
      '#b00000',
      '#222222',
      '#333333',
      '#a00000',
      '#c00000',
      '#d00000',
      '#e00000',
      '#f00000',
    ]);
    expect(order.fixed).toBe(1);
    expect(order.more).toBe(true);
  });

  test('folded: six swatches, the fixed one first', () => {
    const order = paletteOrder(base);
    expect(order.swatches).toHaveLength(ROW_MAX);
    expect(order.swatches[0]).toBe('auto');
    expect(order.more).toBe(true);
  });

  test('folded: the colour in use is never hidden; it moves next to the fixed swatches', () => {
    const order = paletteOrder({ ...base, current: '#F00000' });
    expect(order.swatches).toEqual(['auto', '#f00000', '#a00000', '#b00000', '#c00000', '#d00000']);
  });

  test('a row that fits hides nothing', () => {
    const order = paletteOrder({ ...base, presets: presets.slice(0, 5) });
    expect(order.swatches).toHaveLength(6);
    expect(order.more).toBe(false);
  });

  test('null (None) is a fixed swatch too', () => {
    const order = paletteOrder({ ...base, fixed: [null], current: null, open: true });
    expect(order.swatches[0]).toBeNull();
    expect(order.fixed).toBe(1);
  });
});

describe('palette memory', () => {
  const storage = () => {
    const items = new Map<string, string>();
    return {
      items,
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => void items.set(k, v),
    };
  };

  test('unfolded rows are kept in the browser; folding ends Edit mode', () => {
    const store = storage();
    const memory = new PaletteMemory(store);
    memory.toggle('ink');
    memory.setEditing('ink', true);
    expect(new PaletteMemory(store).isOpen('ink')).toBe(true);
    expect(store.items.get('devella-colors-open')).toBe('["ink"]');
    expect(memory.isEditing('ink')).toBe(true);
    memory.toggle('ink');
    expect(memory.isOpen('ink')).toBe(false);
    expect(memory.isEditing('ink')).toBe(false);
  });

  test('every hex applied goes first in its row; at most three', () => {
    const memory = new PaletteMemory(storage());
    for (const c of ['#111111', '#222222', 'auto', null, '#333333', '#444444', '#222222']) {
      memory.used('fill', c);
    }
    expect(memory.recents('fill')).toEqual(['#222222', '#444444', '#333333']);
    expect(memory.recents('ink')).toEqual([]);
  });

  test('a preset applied keeps its place: it never becomes a recent colour', () => {
    const memory = new PaletteMemory(storage());
    memory.used('fill', '#123456', presets);
    memory.used('fill', '#C00000', presets);
    expect(memory.recents('fill', presets)).toEqual(['#123456']);
    const order = paletteOrder({
      ...base,
      current: '#c00000',
      recents: memory.recents('fill', presets),
    });
    expect(order.swatches).toEqual(['auto', '#123456', '#a00000', '#b00000', '#c00000', '#d00000']);
  });

  test('presets an older version kept as recents are left out', () => {
    const store = storage();
    store.items.set(
      'devella-recent-colors',
      JSON.stringify({ 'panel:fill': ['#c00000', '#123456'] }),
    );
    expect(new PaletteMemory(store).recents('fill', presets)).toEqual(['#123456']);
  });
});
