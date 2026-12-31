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

/** The mouse or pen on the canvas, which starts at the page's top-left corner. */
export function pointer(
  root: FakeElement,
): (type: string, clientX: number, clientY: number) => void {
  const svg = root.children[0] as FakeElement;
  Object.assign(svg, { getBoundingClientRect: () => ({ left: 0, top: 0 }) });
  return (type, clientX, clientY) =>
    svg.dispatch({ type, clientX, clientY, pointerId: 1, button: 0, preventDefault() {} });
}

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
