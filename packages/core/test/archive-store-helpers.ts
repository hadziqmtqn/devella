// Opening `.devella` files in an editor on a store of the test's, for the tests about it (#345).

import {
  type AssetStore,
  createEditor,
  createEmptyDocument,
  type Document,
  type Editor,
  type EditorOptions,
  writeArchive,
} from '../src';
import { type FakeElement, fakeContainer } from './fake-dom';
import { fakeProcessor } from './image-helpers';

export function mountOn(
  assets: EditorOptions['assets'],
  document: Document,
): { editor: Editor; root: FakeElement } {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, {
    ...{ document, assets, toolbar: false, imageProcessor: fakeProcessor() },
  });
  return { editor, root };
}

export const mount = (
  assets: AssetStore,
  document: Document = createEmptyDocument('Mine'),
): Editor => mountOn(assets, document).editor;

export const id = (i: number): string => i.toString(16).padStart(64, '0');

/** A `.devella` file with a picture for each of `ids`. */
export function archive(ids: readonly string[]): Blob {
  const document: Document = {
    ...createEmptyDocument('Theirs'),
    elements: ids.map((assetId, i) => ({
      ...{ id: `p${i}`, type: 'image', parentId: null, assetId },
      ...{ x: 0, y: 0, rotation: 0, z: i, locked: false, width: 40, height: 30 },
    })),
    assets: Object.fromEntries(
      ids.map((id) => [
        id,
        {
          ...{ id, kind: 'raster', mime: 'image/webp', width: 4, height: 3, bytes: 1, name: '' },
          ...{ store: 'local', ref: id },
        },
      ]),
    ),
  };
  const files = new Map(ids.map((id) => [id, new TextEncoder().encode(`file ${id}`)]));
  return new Blob([writeArchive(document, files) as BlobPart]);
}
