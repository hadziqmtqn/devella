// The Devella document, schema version 2. Mirrors the "Skema data dokumen" section of the spec.

/** Version of the document schema this build reads and writes. */
export const SCHEMA_VERSION = 2;

export interface Document {
  schemaVersion: 2;
  id: string;
  /** File name; shown top-left and used as the start of export file names. */
  title: string;
  layout: { mode: 'free' | 'notebook'; notebookGap: number };
  viewport: { x: number; y: number; zoom: number };
  /** `color: null` follows the theme. */
  canvas: { color: string | null; template: CanvasTemplate };
  sheets: Sheet[];
  elements: Element[];
  /** Asset metadata keyed by asset id. The files live in the asset store, not in this JSON. */
  assets: Record<string, Asset>;
  /**
   * Favourite colours the user saved, shared by every palette: `#rrggbb` in lower case, the newest
   * last, at most 24. Optional: documents without favourites leave it out.
   */
  favColors?: string[];
}

export type CanvasTemplate = 'blank' | 'lined' | 'grid' | 'dot';
export type PaperTemplate = CanvasTemplate | 'cornell' | 'daily' | 'weekly' | 'cover';
export type PaperSize =
  | 'a3'
  | 'a4'
  | 'a5'
  | 'b5'
  | 'letter'
  | 'legal'
  | 'folio'
  | 'square'
  | 'custom';

export interface Asset {
  /** SHA-256 hash of the file. */
  id: string;
  kind: 'raster' | 'svg';
  mime: string;
  width: number;
  height: number;
  bytes: number;
  name: string;
  store: 'local' | 'vault' | 'proxy';
  /** IndexedDB key, vault path or bucket object key. */
  ref: string;
  /**
   * An SVG drawn in one colour, which a tint can recolour. Optional, so documents without it
   * are still schema 2.
   */
  monochrome?: boolean;
  /** Set when the asset came from an icon pack. */
  source?: { pack: string; icon: string; version: string; license: string };
}

export interface Sheet {
  id: string;
  name: string;
  /** Position in free layout. */
  x: number;
  y: number;
  /** Size in px at zoom 1 (96 px per inch). */
  width: number;
  height: number;
  /** Both optional: derived from width and height when missing. */
  size?: PaperSize;
  orientation?: 'portrait' | 'landscape';
  paper: {
    color: string;
    template: PaperTemplate;
    spacing: number;
    lineColor: string;
    texture?: 'grain';
  };
  /** Only for the `cover` template. */
  cover?: { color: string; pattern: 'plain' | 'linen' | 'dots' | 'stripes' };
  /** Order in notebook layout. */
  order: number;
}

export interface TextStyle {
  /** For example 'Patrick Hand' (default) or 'Caveat'. */
  font: string;
  fontSize: number;
  /** Hex, or 'auto': dark on paper, light on a dark canvas. */
  color: string;
  align: 'left' | 'center' | 'right';
  lineHeight: number;
  /** Highlight for the whole block; per-word highlights live in the text. */
  highlight?: string | null;
  /** Slightly slanted letters and a wavy baseline. */
  natural?: boolean;
  /** Line spacing of the ruled paper the text sits on. */
  ruled?: number;
}

/** Marker of a checklist: round or square. */
export type CheckStyle = 'bullet' | 'box';
export type Sloppiness = 'neat' | 'hand';

export interface BaseElement {
  id: string;
  /** Sheet id, or null for an element on the canvas. */
  parentId: string | null;
  x: number;
  y: number;
  /** Degrees (-180..180) around the block's centre. */
  rotation: number;
  /** Stacking order within the parent. */
  z: number;
  locked: boolean;
  /** Elements with the same groupId are selected and moved together. */
  groupId?: string;
}

/** Text box: fixed width or follows the content; height comes from the content. */
export interface TextElement extends BaseElement {
  type: 'text';
  /** Compact Markdown (see "Teks kaya"). */
  text: string;
  style: TextStyle;
  width: number;
  autoWidth: boolean;
  checkStyle?: CheckStyle;
}

/** Sticky note: coloured background, height follows the content. */
export interface NoteElement extends BaseElement {
  type: 'note';
  text: string;
  style: TextStyle;
  width: number;
  minHeight: number;
  color: string;
  padding: number;
  checkStyle?: CheckStyle;
  pinned?: boolean;
}

/** To-do list: a title and items that can be checked; progress comes from the items. */
export interface TodoElement extends BaseElement {
  type: 'todo';
  title: string;
  items: { text: string; done: boolean }[];
  width: number;
  color: string;
  style: TextStyle;
  checkStyle?: CheckStyle;
}

/** Table: cell text per row; column widths can change. */
export interface TableElement extends BaseElement {
  type: 'table';
  cells: string[][];
  colWidths: number[];
  header: boolean;
  headerFill: string;
  stroke: string;
  strokeStyle: Sloppiness;
  seed: number;
  style: TextStyle;
}

/** The block a line end is attached to. */
export interface Binding {
  elementId: string;
  /**
   * A body row of a table (index into `cells`, never the header row). The end then leaves from
   * that row's left or right side instead of the table's outline. Optional, so still schema 2.
   */
  row?: number;
}

export type ShapeKind = 'rect' | 'ellipse' | 'diamond' | 'line' | 'arrow' | 'star';
export type LineRoute = 'straight' | 'curve' | 'elbow' | 'smooth';
/** What is drawn at a line's end: nothing, an arrowhead, or a crow's foot. */
export type LineHead = 'none' | 'arrow' | 'one' | 'many' | 'one-or-many';

/**
 * A shape, optionally with a label inside. Lines and arrows run from (x, y) to
 * (x + width, y + height), so width and height can be negative.
 */
export interface ShapeElement extends BaseElement {
  type: 'shape';
  shape: ShapeKind;
  width: number;
  height: number;
  /** Hex or 'auto'. */
  stroke: string;
  fill: string | null;
  /** Rectangle, ellipse and diamond. */
  fillStyle?: 'solid' | 'hachure' | 'cross' | 'dots';
  /** Rectangle only. */
  edges?: 'sharp' | 'round';
  /** Shown as Sloppiness in the UI. */
  strokeStyle: Sloppiness;
  wobble: number;
  seed: number;
  strokeDash?: 'solid' | 'dashed' | 'dotted';
  /** Lines and arrows only. */
  route?: LineRoute;
  bend?: number;
  /** Default `none`. */
  startHead?: LineHead;
  /** Default `arrow` for an arrow, `none` for a line. */
  endHead?: LineHead;
  /** Ends attached to blocks. */
  startBinding?: Binding;
  endBinding?: Binding;
  /** Direction an attached elbow line leaves in. */
  axis?: 'x' | 'y';
  /**
   * Which way the edge runs that an attached end with a crow's foot stands on, in degrees from
   * the x axis (0 up to 180). Worked out from the block, like `axis`.
   */
  startEdge?: number;
  endEdge?: number;
  label?: { text: string; style: TextStyle; verticalAlign: 'top' | 'middle' };
}

export interface HighlightElement extends BaseElement {
  type: 'highlight';
  color: string;
  size: number;
  opacity: number;
  points: [number, number][];
}

/** Washi tape: a strip from the first point to the second. */
export interface TapeElement extends BaseElement {
  type: 'tape';
  color: string;
  size: number;
  pattern: 'plain' | 'stripes' | 'dots' | 'grid';
  seed: number;
  cover?: boolean;
  points: [[number, number], [number, number]];
}

/** Built-in sticker: vector art in a 100 × 100 box stretched to its size. */
export interface StickerElement extends BaseElement {
  type: 'sticker';
  name: string;
  width: number;
  height: number;
}

/** Freehand stroke; points are [x, y, pressure] relative to the element's x, y. */
export interface StrokeElement extends BaseElement {
  type: 'stroke';
  tool: 'pen' | 'marker';
  color: string;
  size: number;
  points: [number, number, number][];
}

/** Image or logo; the file is in the asset store. */
export interface ImageElement extends BaseElement {
  type: 'image';
  assetId: string;
  width: number;
  height: number;
  caption?: { text: string; style: TextStyle };
  /** Tint for one-colour icons; `auto` is the ink of the surface under it (as text has). */
  tint?: string | null;
}

export type Element =
  | TextElement
  | NoteElement
  | TodoElement
  | TableElement
  | ShapeElement
  | HighlightElement
  | TapeElement
  | StickerElement
  | StrokeElement
  | ImageElement;

export type ElementType = Element['type'];
