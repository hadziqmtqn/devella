// @devella/icons-iconify: searches Iconify online from the Devella Library, in the icon sets whose
// licence the host allows. Nothing is fetched until the user turns the source on in the Library
// and searches.

import type { Editor } from '@devella/core';
import { type IconifyOptions, iconifySource } from './source';

export {
  DEFAULT_LICENSES,
  type IconifySetInfo,
  isLogoSet,
  needsCredit,
  type SetRules,
  setAllowed,
} from './licenses';
export { DEFAULT_API_HOST, IconifyError, type IconifyOptions, iconifySource } from './source';

/** Adds the Iconify source to `editor`'s Library. Returns a function that removes it. */
export function registerIconify(
  editor: Pick<Editor, 'registerIconSource'>,
  options: IconifyOptions = {},
): () => void {
  return editor.registerIconSource(iconifySource(options));
}
