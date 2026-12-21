import { defineDevellaCanvas } from './element';

export { SCHEMA_VERSION } from '@devella/core';
export type { AutosaveRecord, AutosaveStep } from './autosave/autosave';
export { AUTOSAVE_DB } from './autosave/indexeddb';
export { browserClipboard, CLIPBOARD_READ_TIMEOUT } from './clipboard';
export {
  type AutosaveDocumentDetail,
  type AutosaveErrorDetail,
  DevellaCanvas,
  defineDevellaCanvas,
  TAG_NAME,
} from './element';
export { ICON_PACKS_DB, indexedDbIconPacks } from './icon-packs';
export { ASSETS_DB, indexedDbAssets } from './images/assets';
export {
  defaultSvgSanitizer,
  domPurifySvgSanitizer,
  type SanitizerWindow,
} from './images/sanitize';
export { imageWorker } from './images/worker';

defineDevellaCanvas();
