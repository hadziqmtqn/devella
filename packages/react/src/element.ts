// The <devella-canvas> the wrapper mounts: made with its options set before it joins the page (so
// the editor starts with the right document and UI), and its events passed to the latest props.
import { type DevellaCanvas as CanvasElement, defineDevellaCanvas, TAG_NAME } from '@devella/web';
import type { DevellaCanvasProps } from './props';

/** Options <devella-canvas> reads only when it joins the page: not `ui.insets`, which apply at once. */
export function uiKey(props: DevellaCanvasProps): string {
  return JSON.stringify([props.toolbar !== false, { ...props.ui, insets: undefined }]);
}

/** The insets in `ui`, compared by value: hosts often write `ui` inline. */
export function insetsKey(props: DevellaCanvasProps): string {
  return JSON.stringify(props.ui?.insets ?? null);
}

/** A <devella-canvas> with `props`' options, not yet on the page. */
export function makeCanvas(owner: Document, props: DevellaCanvasProps): CanvasElement {
  defineDevellaCanvas();
  const el = owner.createElement(TAG_NAME);
  el.style.display = 'block';
  el.style.width = '100%';
  el.style.height = '100%';
  if (props.fonts) el.fonts = props.fonts;
  if (props.svgSanitizer) el.svgSanitizer = props.svgSanitizer;
  if (props.assets) el.assets = props.assets;
  if (props.fileSaver) el.fileSaver = props.fileSaver;
  if (props.theme) el.theme = props.theme;
  if (props.autosave !== undefined) el.autosave = props.autosave;
  if (props.document !== undefined) el.document = props.document;
  setUi(el, props);
  return el;
}

/** Sets the options read when the element joins the page. */
export function setUi(el: CanvasElement, props: DevellaCanvasProps): void {
  el.toolbar = props.toolbar !== false;
  el.ui = props.ui;
}

/**
 * Passes the element's events to the props `latest()` returns; `shown` hears of each document the
 * editor shows, so the same one coming back as the `document` prop is not loaded again.
 */
export function listen(
  el: CanvasElement,
  latest: () => DevellaCanvasProps,
  shown: (document: unknown) => void,
): () => void {
  const handlers: { [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void } = {
    'devella-change': ({ detail }) => {
      shown(detail.document);
      latest().onChange?.(detail);
    },
    'devella-themechange': ({ detail }) => latest().onThemeChange?.(detail),
    'devella-restore': ({ detail }) => {
      shown(detail.document);
      latest().onRestore?.(detail);
    },
    'devella-save': ({ detail }) => latest().onSave?.(detail),
    'devella-autosave-error': ({ detail }) => latest().onAutosaveError?.(detail),
  };
  const entries = Object.entries(handlers) as [string, EventListener][];
  for (const [type, handler] of entries) el.addEventListener(type, handler);
  return () => {
    for (const [type, handler] of entries) el.removeEventListener(type, handler);
  };
}
