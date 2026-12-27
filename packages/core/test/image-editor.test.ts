import { describe, expect, test } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  createTranslator,
  type Document,
  type Editor,
  type EditorOptions,
  type ImageElement,
  ImageImportError,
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

const ids = (entries: readonly BarEntry[]) =>
  entries.map((e) => (e === 'sep' ? '|' : e.id)).join(' ');

const pictures = (editor: Editor) =>
  editor.getDocument().elements.filter((el): el is ImageElement => el.type === 'image');

describe('importing pictures in the editor', () => {
  test('without an image processor, pictures cannot be imported', async () => {
    const editor = mount({ imageProcessor: undefined });
    expect(editor.canInsertImages()).toBe(false);
    const result = await editor.insertImages([picture(10, 10)]);
    expect(result.ids).toEqual([]);
    // Nothing is wrong with the file: there is nothing here to process it.
    expect(result.failed).toEqual([{ name: 'pic.png', problem: 'no-processor' }]);
    expect(pictures(editor)).toHaveLength(0);
  });

  test('a processor that cannot run fails every import, and exports go on working', async () => {
    const refuse = () => Promise.reject(new ImageImportError('no-processor'));
    const editor = mount({ imageProcessor: { hash: refuse, process: refuse } });
    editor.addSheet();
    for (const name of ['first.png', 'second.png']) {
      const result = await editor.insertImages([picture(10, 10, name)]);
      expect(result).toEqual({ ids: [], failed: [{ name, problem: 'no-processor' }], skipped: 0 });
    }
    expect(await editor.exportSvg({ scope: 'pages' })).toHaveLength(1);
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

describe('icon quick sizes (#262)', () => {
  const icon = (id: string, extra: Partial<ImageElement> = {}): ImageElement => ({
    id,
    type: 'image',
    parentId: null,
    x: 100,
    y: 100,
    rotation: 0,
    z: 1,
    locked: false,
    assetId: 'house',
    width: 96,
    height: 72,
    ...extra,
  });
  function iconEditor(elements: ImageElement[]) {
    const doc = createEmptyDocument('Icons');
    doc.assets = {
      house: {
        id: 'house',
        kind: 'svg',
        mime: 'image/svg+xml',
        width: 24,
        height: 18,
        bytes: 10,
        name: 'house.svg',
        store: 'local',
        ref: 'house',
        source: { pack: 'e2e', icon: 'house', version: '1', license: 'MIT' },
      },
      photo: {
        id: 'photo',
        kind: 'raster',
        mime: 'image/webp',
        width: 400,
        height: 200,
        bytes: 10,
        name: 'photo.webp',
        store: 'local',
        ref: 'photo',
      },
    };
    doc.elements = elements;
    return mount({}, doc);
  }
  const el = (editor: Editor, id: string) => pictures(editor).find((p) => p.id === id);

  test('setImageSize: the longest side, proportions and centre kept, one undo step', () => {
    const editor = iconEditor([icon('a'), icon('b', { width: 30, height: 60, x: 0, y: 0 })]);
    expect(editor.setImageSize(48, ['a', 'b'])).toBe(true);
    expect(el(editor, 'a')).toMatchObject({ width: 48, height: 36, x: 124, y: 118 });
    expect(el(editor, 'b')).toMatchObject({ width: 24, height: 48, x: 3, y: 6 });
    // Already that size: nothing changes, no undo step.
    expect(editor.setImageSize(48, ['a'])).toBe(false);
    editor.undo();
    expect(el(editor, 'a')).toMatchObject({ width: 96, height: 72, x: 100, y: 100 });
    expect(el(editor, 'b')).toMatchObject({ width: 30, height: 60 });
    expect(editor.setImageSize(0, ['a'])).toBe(false);
  });

  test('locked pictures keep their size', () => {
    const editor = iconEditor([icon('a', { locked: true })]);
    expect(editor.setImageSize(32, ['a'])).toBe(false);
    expect(el(editor, 'a')).toMatchObject({ width: 96, height: 72 });
  });

  test('the bubble and the panel offer 32 / 48 / 64 for icons from a pack, not for photos', () => {
    const editor = iconEditor([
      icon('a', { width: 64, height: 48 }),
      icon('p', { assetId: 'photo' }),
    ]);
    const memory = new PaletteMemory(null);
    const palette = { editor, t, memory, notify: () => {}, changed: () => {} };
    const of = (selection: string[]) => {
      const elements = pictures(editor).filter((p) => selection.includes(p.id));
      return {
        bubble: bubbleEntries({ editor, t, ids: selection, elements }, () => {}),
        panel: imageRows({ editor, t, ids: selection, elements }, palette),
      };
    };
    const { bubble, panel } = of(['a']);
    expect(ids(bubble)).toBe('caption replace | icon-size | delete | more');
    const chip = bubble.find((e) => e !== 'sep' && e.id === 'icon-size');
    if (chip === undefined || chip === 'sep' || chip.kind !== 'chip') throw new Error('no chip');
    expect(chip.label).toBe('Size');
    expect(chip.face).toEqual({ text: '64' });
    expect(chip.choices.map((c) => [c.label, c.checked])).toEqual([
      ['32 px', false],
      ['48 px', false],
      ['64 px', true],
    ]);
    chip.choices[0]?.run();
    expect(el(editor, 'a')).toMatchObject({ width: 32, height: 24 });
    expect(panel.map((r) => r.id)).toContain('icon-size');

    expect(ids(of(['p']).bubble)).toBe('caption replace | delete | more');
    expect(of(['p']).panel.map((r) => r.id)).not.toContain('icon-size');
    // A photo among the icons: no sizes.
    expect(ids(of(['a', 'p']).bubble)).not.toContain('icon-size');
  });
});
