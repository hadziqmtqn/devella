export { createEditor, type Editor, type EditorOptions } from './editor';
export {
  createTranslator,
  englishMessages,
  type Message,
  type MessageParams,
  type Messages,
  type PluralMessage,
  type Translate,
  type TranslatorOptions,
} from './i18n';

/** Version of the document schema this build reads and writes. */
export const SCHEMA_VERSION = 2;
