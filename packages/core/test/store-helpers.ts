// A document and what an autosave sees, for the tests of the document store.

import type { ChangeEvent, Document, DocumentStore, Element } from '../src';
import { example } from './fixtures';

export const doc = (elements: Element[] = []): Document => ({
  ...(structuredClone(example) as Document),
  elements,
});

/** Records what an autosave would have written: the document of the last change event. */
export function saver(store: DocumentStore): {
  readonly last: ChangeEvent | undefined;
  readonly saved: ChangeEvent[];
} {
  const saved: ChangeEvent[] = [];
  store.on('change', (event) => saved.push(event));
  return {
    get last() {
      return saved.at(-1);
    },
    saved,
  };
}

/** The ids of its elements, in order. */
export const ids = (store: DocumentStore): string[] => store.document.elements.map((el) => el.id);
