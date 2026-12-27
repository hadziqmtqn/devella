// What the user reads when pictures could not be imported (#319), from the editor's `imageproblem`
// event: one message per import. One file is named with its reason; several are counted, with the
// reason when it is the same for all of them. Only the public editor API.

import type { Editor } from '../../api';
import type { MessageParams, Translate } from '../../i18n';
import type { ImageProblem } from '../../image/problems';
import { MAX_IMAGE_FILES } from '../../image/processor';

/** The longest file name a message shows, characters: a longer one loses its middle. */
const NAME_LENGTH = 32;
/** What is kept of a long name's end: the last digits of a photo's number, and its extension. */
const NAME_END = 10;

function shortName(name: string): string {
  const chars = [...name];
  if (chars.length <= NAME_LENGTH) return name;
  const start = chars.slice(0, NAME_LENGTH - NAME_END - 1).join('');
  return `${start}…${chars.slice(-NAME_END).join('')}`;
}

/** The message about `files`, the ones an import left out; null when there are none. */
export function imageProblemText(files: readonly ImageProblem[], t: Translate): string | null {
  const [first] = files;
  if (!first) return null;
  const count = files.length;
  const { problem } = first;
  if (files.some((file) => file.problem !== problem)) return t('image.problem.mixed', { count });
  // These are not about the file: the same for one as for several.
  if (problem === 'no-processor') return t('image.problem.noProcessor');
  if (problem === 'no-sanitizer') return t('image.problem.noSanitizer');
  if (problem === 'limit') return t('image.problem.limit', { count, max: MAX_IMAGE_FILES });
  // A file without a name is counted too.
  const one = count === 1 && first.name !== '';
  const params: MessageParams = one ? { name: shortName(first.name) } : { count };
  switch (problem) {
    case 'format':
      return t(one ? 'image.problem.format' : 'image.problem.formats', params);
    case 'not-stored':
      return t(one ? 'image.problem.notStored' : 'image.problem.notStoredCount', params);
    case 'svg-unusable':
      return t(one ? 'image.problem.empty' : 'image.problem.emptyCount', params);
    default:
      return t(one ? 'image.problem.unreadable' : 'image.problem.unreadableCount', params);
  }
}

/** Shows a message each time an import left files out. Returns a function that stops it. */
export function showImageProblems(
  editor: Editor,
  t: Translate,
  notify: (text: string) => void,
): () => void {
  return editor.on('imageproblem', ({ files }) => {
    const text = imageProblemText(files, t);
    if (text !== null) notify(text);
  });
}
