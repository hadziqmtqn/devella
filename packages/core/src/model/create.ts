import { type Document, SCHEMA_VERSION } from './types';

/** A random id like `doc_k3v9x2m1q7pz`. Uses `crypto.getRandomValues`, which works everywhere. */
export function newId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `${prefix}_${Array.from(bytes, (b) => (b % 36).toString(36)).join('')}`;
}

/** A new document with no sheets or elements on a grid canvas, as the prototype starts. */
export function createEmptyDocument(title: string): Document {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId('doc'),
    title,
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'grid' },
    sheets: [],
    elements: [],
    assets: {},
  };
}
