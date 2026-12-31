// What the tests of exports that wait share: an editor in a page whose fonts the test plays, and two
// notes with a picture from a slow store (server-assets.ts).

import { expect } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  type Document,
  type Editor,
  type EditorOptions,
  type Sheet,
} from '../src';
import { FakeEventTarget, fakeContainer } from './fake-dom';
import { textBox } from './fixtures';
import { fakeProcessor, picture } from './image-helpers';
import { type ServerAssets, serverAssets } from './server-assets';

/** The page's fonts, as the test plays them. */
export interface PageFonts {
  /** There is a font that nothing on screen has asked for yet. */
  missing: boolean;
  /** Runs once that font is asked for, before it is there. */
  arrives(): Promise<void>;
  /** Fonts load from now on, until what it returns is called. */
  busy(): () => void;
}

function pageFonts(): PageFonts {
  let ready: Promise<unknown> = Promise.resolve();
  const fonts = Object.assign(new FakeEventTarget(), {
    missing: false,
    status: 'loaded',
    add() {},
    check: () => !fonts.missing,
    load: async () => {
      await fonts.arrives();
      fonts.missing = false;
      return [];
    },
    arrives: async () => {},
    busy() {
      let done = () => {};
      ready = new Promise<void>((resolve) => {
        done = resolve;
      });
      return done;
    },
  });
  Object.defineProperty(fonts, 'ready', { get: () => ready });
  return fonts;
}

export function mount(options: EditorOptions): {
  editor: Editor;
  fonts: PageFonts;
  copied: Blob[];
} {
  const { container, root } = fakeContainer();
  const fonts = pageFonts();
  const page = root.ownerDocument;
  page.defaultView = Object.assign(new FakeEventTarget(), {
    document: { fonts },
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (id: number) => clearTimeout(id),
    getComputedStyle: () => ({
      position: 'relative',
      backgroundColor: '#ffffff',
      getPropertyValue: () => '',
    }),
    URL: { createObjectURL: () => 'blob:1', revokeObjectURL: () => {} },
  });
  const copied: Blob[] = [];
  const editor = createEditor(container, {
    toolbar: false,
    imageProcessor: fakeProcessor(),
    clipboard: {
      write: async () => {},
      read: async () => null,
      writeImage: async (png) => void copied.push(await png),
    } as EditorOptions['clipboard'],
    ...options,
  });
  return { editor, fonts, copied };
}

export const plain = (doc: unknown): Document => JSON.parse(JSON.stringify(doc));

const sheet = (id: string, order: number): Sheet => ({
  ...{ id, name: `Page ${id}`, x: order * 500, y: 0, width: 400, height: 300, order },
  paper: { color: '#fffdf9', template: 'blank', spacing: 32, lineColor: '#d8d4e8' },
});

/** A note with the pages `ids`, each with its own words and picture `assetId` on it. */
export function note(title: string, ids: string[], assets: Document['assets']): Document {
  const [assetId = ''] = Object.keys(assets);
  const common = { rotation: 0, locked: false, x: 40, y: 40 };
  return {
    ...createEmptyDocument(title),
    sheets: ids.map(sheet),
    elements: ids.flatMap((id) => [
      { ...textBox(`text_${id}`, 20, 200, `${title} ${id}`, 300), parentId: id },
      {
        ...common,
        id: `pic_${id}`,
        type: 'image',
        parentId: id,
        assetId,
        z: 1,
        width: 40,
        height: 20,
      },
    ]),
    assets,
  };
}

/**
 * A slow store with a picture in it, a note "Trip" of two pages that shows it, and a note "Budget"
 * that has the same picture somewhere else, where there is none.
 */
export async function trip(): Promise<{
  server: ServerAssets;
  trip: Document;
  budget: Document;
}> {
  const server = serverAssets();
  const { editor } = mount({ assets: server.store });
  await editor.insertImages([picture(40, 20)]);
  const assets = plain(editor.getDocument()).assets;
  editor.destroy();
  const elsewhere = Object.fromEntries(
    Object.entries(assets).map(([id, asset]) => [id, { ...asset, ref: `gone/${id}` }]),
  );
  server.asked.length = 0;
  server.slow = true;
  return {
    server,
    trip: note('Trip', ['p1', 'p2'], assets),
    budget: note('Budget', ['p1', 'b2', 'b3'], elsewhere),
  };
}

/** Lets what needs nothing from outside go on: the export then waits for the picture. */
export const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

export const PICTURE = 'href="data:image/webp;base64,';

/** That each of `svgs` is of the note "Trip", with the words of page `pages[i]` and the picture. */
export function expectTrip(svgs: readonly string[] | undefined, pages: readonly string[]): void {
  expect(svgs).toHaveLength(pages.length);
  for (const [i, svg] of (svgs ?? []).entries()) {
    expect(svg).toContain(`Trip ${pages[i]}`);
    expect(svg).not.toContain('Budget');
    expect(svg).toContain(PICTURE);
  }
}
