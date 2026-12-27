// The editor's public API: what `createEditor` takes and returns, and its events. Each feature
// declares its own commands next to their code (`PageCommands` in pages.ts, `TableCommands` in
// table/api.ts, …) and `Editor` extends them; editor.ts makes the parts and wires them together.

import type { ArchiveCommands } from './archive/api';
import type { AlignCommands } from './arrange/api';
import type { ClipboardCommands } from './clipboard/api';
import type { EditorClipboard } from './clipboard/host';
import type { ConnectCommands } from './connect/api';
import type { ContextMenuEvent } from './context/target';
import type { DrawingCommands } from './drawing/api';
import type { DrawingChange, DrawingSettings } from './drawing/settings';
import type { ExportCommands } from './export/api';
import type { FavoriteColorCommands } from './favorites';
import type { FindCommands } from './find/api';
import type { FontSource } from './fonts';
import type { GroupCommands } from './groups/api';
import type { TranslatorOptions } from './i18n';
import type { ImageCommands } from './image/api';
import type { ImageOptions } from './image/mount';
import type { ImageProblemEvent } from './image/problems';
import type { EditorActivity } from './input/activity';
import type { ViewCommands } from './input/api';
import type { Viewport } from './input/viewport';
import type { InsertCommands } from './insert/api';
import type { InsetCommands } from './insets';
import type { LibraryCommands } from './library/api';
import type { OwnPackCommands } from './library/own';
import type { IconPackStore } from './library/store';
import type { LineCommands } from './lines/api';
import type { LineDefaults, LineKind } from './lines/commands';
import type { LineToolOptions } from './lines/tool';
import type { Document } from './model';
import type { PageCommands } from './pages';
import type { ReadingCommands, ReadingPage } from './reading';
import type { RichTextCommands } from './richtext/api';
import type { LinkRequest, TextSelection } from './richtext/selection';
import type { ElementCommands } from './selection/api';
import type { SelectionChangeEvent } from './selection/selection';
import type { ShapeCommands } from './shapes/api';
import type { ShapeDefaults } from './shapes/commands';
import type { BoxShapeKind } from './shapes/paths';
import type { ShapeToolOptions } from './shapes/tool';
import type { StickerCommands } from './stickers/api';
import type { ChangeOrigin, Frozen } from './store';
import type { ActiveCellCommands, TableCell } from './table/active-cell';
import type { TableCommands } from './table/api';
import type { TableToolOptions } from './table/tool';
import type { TextCommands } from './text/api';
import type { NoteToolOptions, TextToolOptions } from './text/tool';
import type { TypingCommands } from './text/typing';
import type { ThemeChangeEvent, ThemeCommands, ThemeSetting } from './theme';
import type { TodoCommands } from './todo/api';
import type { TodoToolOptions } from './todo/tool';
import type { InkToolId, ToolChangeEvent, ToolId } from './tools';
import type { UiOptions } from './ui';
import type { FileSaver } from './ui/file-saver';
import type { PreferenceStorage } from './ui/storage';

/** Options for `createEditor`. */
export interface EditorOptions extends ImageOptions {
  /** A saved document (any schema version this build reads). Without one, an empty document. */
  document?: unknown;
  /** BCP 47 language tag for UI text. Default `en`. */
  locale?: TranslatorOptions['locale'];
  /** Translations for `locale`; keys without one fall back to English. */
  messages?: TranslatorOptions['messages'];
  /**
   * Quiet time (ms) before `change` fires, so a burst of edits is saved once. Default 250. A burst
   * also ends when the user leaves the canvas.
   */
  changeDelay?: number;
  /**
   * The theme of the canvas and the built-in UI: `system` (the default) follows the system's light
   * or dark mode as it changes; `light` and `dark` force one; `auto` is read as `system`. Set here,
   * it wins over the choice the user made in the built-in UI earlier (kept in the browser); left
   * out, that choice applies. Change it later with `setTheme`.
   */
  theme?: ThemeSetting | 'auto';
  /** False hides the whole built-in UI. Default true. */
  toolbar?: boolean;
  /**
   * Hides parts of the built-in UI, for example `{ zoom: false }`, and says how much room it keeps
   * clear at the edges (`insets`).
   */
  ui?: UiOptions;
  /**
   * Fonts to add, or to use instead of a bundled font with the same name (Patrick Hand, Caveat,
   * Gochi Hand, Kalam, Playpen Sans, Pacifico), for example `[{ name: 'Caveat', url: '/fonts/caveat.woff2' }]`.
   */
  fonts?: readonly FontSource[];
  /**
   * The system clipboard, for Cut, Copy and Paste in the menu (keyboard shortcuts use the
   * browser's own clipboard events). Without it they work inside the editor only. `@devella/web`
   * passes the browser's.
   */
  clipboard?: EditorClipboard;
  /**
   * Where the built-in UI keeps what it remembers: the user's saved stickers, recent colours, the
   * theme picked in the UI and the settings panel's state (see `PreferenceStorage` for the keys).
   * Default: the page's `localStorage`. A host passes its own to keep them elsewhere, such as an
   * Obsidian vault, where they are backed up and synced.
   */
  preferences?: PreferenceStorage;
  /**
   * Saves the files the built-in UI makes: an export, or Save as .devella file (see `FileSaver`).
   * Default: the browser downloads them. A host passes its own to put them elsewhere, such as an
   * Obsidian vault, or because the web view it runs in ignores downloads.
   */
  fileSaver?: FileSaver;
  /**
   * Where the icon packs the user makes in the Library (from SVG files or a ZIP) are kept; packs
   * in it are registered when the editor mounts. `@devella/web` keeps them in IndexedDB. Default:
   * in memory, for this session.
   */
  iconPacks?: IconPackStore;
}

export interface EditorChangeEvent {
  /** Read-only: the document is frozen. Copy it (`structuredClone`) to edit it elsewhere. */
  document: Frozen<Document>;
  /** Origin of the last change in the burst: `user`, `api` (including `load`) or `undo`. */
  origin: ChangeOrigin;
}

/** A mounted editor. Remove it from the page with `destroy()`. */
export interface Editor
  extends PageCommands,
    ElementCommands,
    ClipboardCommands,
    GroupCommands,
    AlignCommands,
    ShapeCommands,
    LineCommands,
    ConnectCommands,
    TableCommands,
    ActiveCellCommands,
    TodoCommands,
    TypingCommands,
    TextCommands,
    RichTextCommands,
    InsertCommands,
    StickerCommands,
    LibraryCommands,
    OwnPackCommands,
    ArchiveCommands,
    ImageCommands,
    DrawingCommands,
    ViewCommands,
    FindCommands,
    ExportCommands,
    ThemeCommands,
    InsetCommands,
    ReadingCommands,
    FavoriteColorCommands {
  /** Replaces the document; validates and migrates it first. Clears undo history. */
  load(document: unknown): void;
  /** The current document, frozen. Save it as JSON. */
  getDocument(): Frozen<Document>;
  undo(): boolean;
  redo(): boolean;
  /** Whether `undo` has something to undo. */
  canUndo(): boolean;
  /** Whether `redo` has something to redo. */
  canRedo(): boolean;
  /**
   * Picks a tool: `select`, `lasso` (draw a loop: ink and lines about 60% inside it and blocks
   * whose centre is inside are selected; drag inside the selection to move it), `hand` (a drag
   * pans the canvas, with one finger on a touch screen too), `text` (a click or drag on the canvas makes a text box), `note` (a
   * sticky note), `rect`, `ellipse` and `diamond` (drag to draw a shape, Shift for a square or
   * circle; a click makes one of the default size), `line` and `arrow` (drag from one point to
   * another; an end on a block attaches to it, to a table's body row when it lands on one, and
   * Alt draws without attaching; a click makes a 160 px line), `table` (a 3 × 3 table; typing starts in its
   * first cell), `todo` (a to-do list; typing starts in its first item), `pen` and `highlighter`
   * (drag to draw freehand; each stroke is one undo step; Shift draws a straight highlighter line)
   * `eraser` (drag over pen strokes, highlighter strokes and washi tape to erase them whole) or
   * `washi` (drag to lay a strip of tape, Shift in 15° steps; a click lays a short 140 px piece).
   * Options set what new blocks look like and are kept for the next time; for the pen,
   * highlighter and washi tape they are `getDrawingDefaults`' settings. After placing a block the
   * editor goes back to `select`; the pen, highlighter, eraser, washi tape and hand stay picked.
   */
  setTool(tool: 'select' | 'lasso' | 'hand'): void;
  setTool(tool: 'text', options?: TextToolOptions): void;
  setTool(tool: 'note', options?: NoteToolOptions): void;
  setTool(tool: BoxShapeKind, options?: ShapeToolOptions): void;
  setTool(tool: LineKind, options?: LineToolOptions): void;
  setTool(tool: 'table', options?: TableToolOptions): void;
  setTool(tool: 'todo', options?: TodoToolOptions): void;
  setTool(tool: InkToolId | 'washi', options?: DrawingChange): void;
  setTool(tool: 'eraser'): void;
  getTool(): ToolId;
  /**
   * What `tool` places next: the options `setTool` and restyling commands have kept for it, as a
   * frozen copy. Null for `select`. The tool strip and the settings panel show these.
   */
  getToolOptions(tool: BoxShapeKind): Readonly<ShapeDefaults>;
  getToolOptions(tool: LineKind): Readonly<LineDefaults>;
  getToolOptions(tool: InkToolId | 'washi'): Readonly<DrawingSettings>;
  getToolOptions(tool: ToolId): unknown;
  /**
   * Whether this build has `tool`. The built-in toolbar shows tools later versions add (lasso) and
   * disables those this returns false for.
   */
  hasTool(tool: unknown): tool is ToolId;
  /** Puts keyboard focus on the canvas, so the editor's shortcuts reach it. */
  focus(): void;
  /**
   * What the user is busy with on the canvas: the block being typed in, and whether a press is
   * being dragged (moving, resizing, rotating, drawing; a pan is not a drag).
   */
  getActivity(): Readonly<EditorActivity>;
  /**
   * Fires after a burst of changes: `changeDelay` ms after the last one, or at once when the user
   * leaves the canvas (a press outside it, focus moving out) or uses a shortcut with Ctrl, Cmd or
   * Alt. Save from here. The document has a text edit that is still open in it, so it can have an
   * empty text box.
   *
   * At once is mostly before the host acts on that press or key, but it is no promise: a plain key
   * and Alt with a symbol do not count, and a capturing listener on the window that was added before
   * the editor runs first. To be sure, read `getDocument()` before showing something else.
   */
  on(type: 'change', listener: (event: EditorChangeEvent) => void): () => void;
  /** Fires at most once per frame, when the viewport was drawn at a new pan or zoom. */
  on(type: 'viewport', listener: (viewport: Frozen<Viewport>) => void): () => void;
  /** Fires when the selection changes, at once (not debounced). */
  on(type: 'selectionchange', listener: (event: SelectionChangeEvent) => void): () => void;
  /** Fires when typing in a block starts or ends, or a drag on the canvas starts or ends. */
  on(type: 'activity', listener: (activity: Readonly<EditorActivity>) => void): () => void;
  /**
   * Fires after a frame drew the document, the selection or the viewport anew, at most once per
   * frame. UI that sits next to blocks on screen re-places itself here.
   */
  on(type: 'draw', listener: () => void): () => void;
  /**
   * Fires when the selection in the text box or sticky note being typed in changes, and when a
   * press that was making it ends (see `getTextSelection`). The format bubble shows from here.
   */
  on(type: 'textselection', listener: (selection: TextSelection | null) => void): () => void;
  /**
   * Fires on Ctrl/Cmd + K while typing in a text box or sticky note: the link box is asked for.
   * The built-in format bubble opens it; with `toolbar: false` a host can show its own and apply
   * it with `formatText({ link })`.
   */
  on(type: 'linkrequest', listener: (request: LinkRequest) => void): () => void;
  /**
   * Fires when the theme setting changes (`setTheme`, or the built-in UI's Theme control), or when
   * the system's mode changes what `system` resolves to.
   */
  on(type: 'themechange', listener: (event: ThemeChangeEvent) => void): () => void;
  /**
   * Fires when reading mode starts, shows another page, or the page it shows is renamed or
   * moved, with that page; and with null when it stops.
   */
  on(type: 'readingchange', listener: (page: ReadingPage | null) => void): () => void;
  /** Fires when the tool changes (`setTool`, a key, or back to select after placing a block). */
  on(type: 'toolchange', listener: (event: ToolChangeEvent) => void): () => void;
  /**
   * Fires when the selected table's active cell changes (a click on a cell, the arrow keys,
   * `setActiveTableCell`, a row or column taken away), with the cell, or null when there is none.
   */
  on(type: 'tablecellchange', listener: (cell: TableCell | null) => void): () => void;
  /** Fires when icon packs or icon sources are registered or removed (the Library). */
  on(type: 'librarychange', listener: () => void): () => void;
  /**
   * Fires once per import that left files out, with each file and why: from the picker, a drop, a
   * paste, `replaceImage`, `insertIcon` or `insertSourceIcon`. `insertImages` fires nothing, its
   * result says it. The built-in UI shows a message; with `toolbar: false` a host can show its own.
   */
  on(type: 'imageproblem', listener: (event: ImageProblemEvent) => void): () => void;
  /**
   * Fires when the user asks for a context menu: a right click or a long press on the canvas, or
   * Shift + F10 (or the menu key). What is under the pointer is selected first (a block inside the
   * selection keeps it; an empty spot clears it). The built-in UI shows its menu from here; with
   * `toolbar: false` a host can show its own. While anything listens, the browser's menu does not
   * open on the canvas; in a text field it still does.
   */
  on(type: 'contextmenu', listener: (event: ContextMenuEvent) => void): () => void;
  /** Removes the editor. A change still waiting for `changeDelay` fires first. */
  destroy(): void;
}
