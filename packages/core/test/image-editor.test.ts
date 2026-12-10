import { describe, expect, test } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  createTranslator,
  type Document,
  type Editor,
  type EditorOptions,
  type ImageElement,
  memoryAssetStore,
} from '../src';
import type { ContextMenuEvent } from '../src/context/target';
import { bubbleEntries } from '../src/ui/bubble/contents';
import { type BarEntry, joinGroups } from '../src/ui/bubble/model';
import { imageSections } from '../src/ui/context-menu/items/image';
import { insertHere } from '../src/ui/context-menu/items/insert';
import { isItem, type MenuContext, type MenuItem } from '../src/ui/context-menu/model';
import { PaletteMemory } from '../src/ui/settings-panel/palette/memory';
import { imageRows } from '../src/ui/settings-panel/sections/image';
import { fakeContainer } from './fake-dom';
import { fakeProcessor, picture, SVG_ICON, svgFile } from './image-helpers';

const t = createTranslator();

function mount(options: EditorOptions = {}, document?: Document): Editor {
  const { container } = fakeContainer();
  return createEditor(container, {
    document: document ?? createEmptyDocument('Pictures'),
    toolbar: false,
    imageProcessor: fakeProcessor(),
    ...options,
  });
}

const pictures = (editor: Editor) =>
  editor.getDocument().elements.filter((el): el is ImageElement => el.type === 'image');

describe('importing pictures in the editor', () => {
  test('without an image processor, pictures cannot be imported', async () => {
    const editor = mount({ imageProcessor: undefined });
    expect(editor.canInsertImages()).toBe(false);
    const result = await editor.insertImages([picture(10, 10)]);
    expect(result.ids).toEqual([]);
    expect(pictures(editor)).toHaveLength(0);
  });

  test('insertImages: one undo step, selected, the same file stored once, the rest reported', async () => {
    const editor = mount();
    expect(editor.canInsertImages()).toBe(true);
    const files = [
      picture(3000, 1500, 'big.png'),
      picture(3000, 1500, 'copy.png'),
      svgFile(),
      new File(['x'], 'notes.txt', { type: 'text/plain' }),
    ];
    const result = await editor.insertImages(files, { at: { x: 500, y: 300 } });
    expect(result.ids).toHaveLength(2);
    expect(result.failed).toEqual([{ name: 'icon.svg', problem: 'no-sanitizer' }]);
    expect(result.skipped).toBe(1);
    expect(editor.getSelection()).toEqual(result.ids);
    const [a, b] = pictures(editor);
    expect(a?.assetId).toBe(b?.assetId);
    expect(Object.keys(editor.getDocument().assets)).toHaveLength(1);
    expect(editor.getDocument().assets[a?.assetId as string]).toMatchObject({
      width: 2560,
      height: 1280,
      mime: 'image/webp',
    });
    expect([a?.width, a?.height, a && a.x + a.width / 2]).toEqual([480, 240, 500]);
    editor.undo();
    expect(pictures(editor)).toHaveLength(0);
    expect(editor.getDocument().assets).toEqual({});
  });

  test('the host store keeps the files; a sanitizer lets SVG in', async () => {
    const assets = memoryAssetStore();
    const editor = mount({ assets, svgSanitizer: (svg) => svg });
    const { ids } = await editor.insertImages([svgFile()]);
    const el = pictures(editor)[0] as ImageElement;
    expect(ids).toEqual([el.id]);
    const file = await assets.get(el.assetId);
    expect(await file?.text()).toBe(SVG_ICON);
    expect(editor.setImageTint('#2f8a72')).toBe(true);
    expect(pictures(editor)[0]?.tint).toBe('#2f8a72');
  });

  test('replaceImage, setImageCaption and restoreImageShape change the selected picture', async () => {
    const editor = mount();
    const { ids } = await editor.insertImages([picture(400, 200)]);
    const id = ids[0] as string;
    expect(await editor.replaceImage(id, picture(300, 300, 'square.png'))).toBe(true);
    expect(pictures(editor)[0]).toMatchObject({ width: 400, height: 400 });
    expect(Object.keys(editor.getDocument().assets)).toHaveLength(1);
    expect(editor.setImageCaption('Garden')).toBe(true);
    expect(pictures(editor)[0]?.caption?.text).toBe('Garden');
    expect(await editor.replaceImage('nope', picture(1, 1))).toBe(false);
    expect(await editor.replaceImage(id, new File(['?'], 'bad.png', { type: 'image/png' }))).toBe(
      false,
    );
  });

  test('exports embed pictures as data URLs and keep the watermark', async () => {
    const editor = mount();
    await editor.insertImages([picture(200, 100)], { at: { x: 100, y: 100 } });
    const [svg] = await editor.exportSvg({ scope: 'canvas' });
    expect(svg).toContain('href="data:image/webp;base64,');
    expect(svg).toContain('data-layer="watermark"');
  });
});

describe('the built-in UI for pictures', () => {
  async function selected() {
    const editor = mount();
    const { ids } = await editor.insertImages([picture(400, 200)]);
    const elements = pictures(editor);
    return { editor, ids, elements };
  }

  const ids = (entries: readonly BarEntry[]) =>
    entries.map((e) => (e === 'sep' ? '|' : e.id)).join(' ');

  test('the bubble has Caption and Replace for one picture', async () => {
    const { editor, ids: selection, elements } = await selected();
    const entries = bubbleEntries({ editor, t, ids: selection, elements }, () => {});
    expect(ids(entries)).toBe('caption replace | delete | more');
    expect(ids(joinGroups([]))).toBe('');
  });

  test('the panel has Caption, Picture (Original shape, Replace…), and Tint only for one-colour SVG', async () => {
    const { editor, ids: selection, elements } = await selected();
    const memory = new PaletteMemory(null);
    const palette = { editor, t, memory, notify: () => {}, changed: () => {} };
    const rows = imageRows({ editor, t, ids: selection, elements }, palette);
    expect(rows.map((r) => r.id)).toEqual(['caption', 'picture']);
    expect(rows[1]?.entries.map((e) => e.id)).toEqual(['original-shape', 'replace']);
  });

  test('the context menu: caption, Original shape, Replace image…; Insert here offers Image…', async () => {
    const { editor, elements } = await selected();
    const event: ContextMenuEvent = {
      screen: { x: 0, y: 0 },
      world: { x: 40, y: 50 },
      target: {
        kind: 'selection',
        ids: [elements[0]?.id as string],
        element: elements[0]?.id as string,
      },
      source: 'pointer',
    };
    const context = {
      editor,
      t,
      event,
      doc: editor.getDocument(),
      elements,
      element: elements[0] ?? null,
      sheet: null,
      rename: () => {},
    } as MenuContext;
    const items = (imageSections[0]?.items(context) ?? []).filter(isItem);
    expect(items.map((i) => [i.id, i.label])).toEqual([
      ['caption', 'Add caption'],
      ['original-shape', 'Original shape'],
      ['replace-image', 'Replace image…'],
    ]);
    const insert = insertHere(context, false).submenu?.filter(isItem) as MenuItem[];
    expect(insert.map((i) => i.id)).toContain('insert-image');
    expect(insert.find((i) => i.id === 'insert-image')?.disabled).toBe(false);
  });
});
