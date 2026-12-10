import { normalizeFavorites } from '../color/favorites';
import { isObject } from './check';
import { type MeasureBlock, migrateV1ToV2 } from './migrate';
import { type Document, SCHEMA_VERSION } from './types';
import { DocumentError, validateDocument } from './validate';

export interface LoadOptions {
  /** Measures text-sized blocks so v1 lines can attach to them; see MeasureBlock. */
  measure?: MeasureBlock;
}

/**
 * Reads a document saved by any version of Devella: validates it and migrates it to the current
 * schema. Returns a copy; `input` is never changed. Throws a DocumentError instead of returning a
 * document that would render half.
 */
export function loadDocument(input: unknown, options: LoadOptions = {}): Document {
  if (!isObject(input)) {
    throw new DocumentError([{ path: '(document)', message: 'expected a JSON object' }]);
  }

  const version = input.schemaVersion ?? 1;
  if (version === SCHEMA_VERSION) return tidy(validateDocument(structuredClone(input)));

  if (version === 1) {
    // v1 has the v2 shape minus line bindings, so it is validated as v2 and then migrated.
    const copy = { ...structuredClone(input), schemaVersion: SCHEMA_VERSION };
    return tidy(migrateV1ToV2(validateDocument(copy), options.measure));
  }

  const message =
    typeof version === 'number' && Number.isInteger(version) && version > SCHEMA_VERSION
      ? `is ${version}: saved by a newer version of Devella, which this version (schema ${SCHEMA_VERSION}) can't read`
      : `expected 1 or ${SCHEMA_VERSION}, got ${JSON.stringify(version)}`;
  throw new DocumentError([{ path: 'schemaVersion', message }]);
}

// Favourites that are not six-digit hex, repeats and those past the 24 newest are dropped, so a
// hand-edited file still loads.
function tidy(doc: Document): Document {
  if (doc.favColors !== undefined) doc.favColors = normalizeFavorites(doc.favColors);
  return doc;
}
