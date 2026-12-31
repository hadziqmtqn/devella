// The props of <DevellaCanvas>: the options of <devella-canvas> (@devella/web) and callbacks for
// its events and the editor's.
import type {
  AssetStore,
  Editor,
  EditorChangeEvent,
  FileSaver,
  FontSource,
  Frozen,
  SelectionChangeEvent,
  SvgSanitizer,
  ThemeChangeEvent,
  ThemeSetting,
  ToolChangeEvent,
  UiOptions,
  Viewport,
} from '@devella/core';
import type { AutosaveDocumentDetail, AutosaveErrorDetail } from '@devella/web';
import type { CSSProperties } from 'react';

export interface DevellaCanvasProps {
  /**
   * A saved document to show (any schema version this build reads). A new value is loaded and
   * undo history starts over; passing back the document from `onChange` loads nothing, so it can
   * be kept in state.
   */
  document?: unknown;
  /** Key to autosave the document under in IndexedDB; restored on the next visit. */
  autosave?: string;
  /** `system` (the default), `light` or `dark`. */
  theme?: ThemeSetting | 'auto';
  /** Fonts to add, or to use instead of a bundled one with the same name. */
  fonts?: readonly FontSource[];
  /** Cleans imported SVG files; DOMPurify by default. It cannot be turned off. */
  svgSanitizer?: SvgSanitizer;
  /**
   * Where picture files are kept, for example on the app's own server; in this browser's IndexedDB
   * by default. The latest one is always called, so it can be written inline, but a document given
   * together with a new one asks for all its pictures anew.
   */
  assets?: AssetStore;
  /**
   * Saves the files the built-in UI makes (exports and `.devella` files), for example into the
   * app's own storage. Without it the browser downloads them.
   */
  fileSaver?: FileSaver;
  /**
   * False hides the whole built-in UI. Changing it (or `ui`) rebuilds the editor with the current
   * document; undo history starts over.
   */
  toolbar?: boolean;
  /**
   * Hides parts of the built-in UI, for example `{ zoom: false }`. Its `insets` (the room the UI
   * keeps clear for a host's bar, `{ insets: { bottom: 56 } }`) change without a rebuild.
   */
  ui?: UiOptions;

  /** The editor is ready (again, after a `toolbar` or `ui` change rebuilt it). */
  onReady?: (editor: Editor) => void;
  /**
   * After a burst of edits, or at once when the user leaves the canvas: save `event.document` from
   * here. Not called after an unmount: when your own code takes the canvas away within 250 ms of an
   * edit, save `getDocument()` from the `ref` first.
   */
  onChange?: (event: EditorChangeEvent) => void;
  onThemeChange?: (event: ThemeChangeEvent) => void;
  onSelectionChange?: (event: SelectionChangeEvent) => void;
  onToolChange?: (event: ToolChangeEvent) => void;
  /** At most once per frame, when the view was drawn at a new pan or zoom. */
  onViewportChange?: (viewport: Frozen<Viewport>) => void;
  /** Autosave showed the document stored under `autosave`. */
  onRestore?: (detail: AutosaveDocumentDetail) => void;
  /** Autosave stored the document. */
  onSave?: (detail: AutosaveDocumentDetail) => void;
  onAutosaveError?: (detail: AutosaveErrorDetail) => void;

  /** On the wrapping <div>, which the editor fills: give it a size. */
  className?: string;
  style?: CSSProperties;
  id?: string;
}
