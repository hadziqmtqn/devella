// Dragging a tile out of the Library onto the canvas: past a few px the tile's picture follows the
// pointer, and letting go over the canvas (not over a panel or bar) places it there. A press that
// does not move stays a click. Only the public editor API: `getViewport` for where it lands.

import type { Editor } from '../../api';
import type { Point } from '../../model/geometry';

/** How far the pointer moves before a press on a tile becomes a drag, px. */
const DRAG_START = 5;

export interface TileDragOptions {
  /** The editor's container: drops count only over its canvas. */
  container: HTMLElement;
  /** The built-in UI's root: drops over its parts (panels, bars) do nothing. */
  ui: HTMLElement;
  editor: Editor;
  /** The tile under a press, or null when it is not on a tile. */
  tileAt(target: EventTarget | null): HTMLElement | null;
  /** The source of the tile's picture, or '' while it has none. */
  picture(tile: HTMLElement): string;
  /** Places the tile's item at world point `at`. */
  drop(tile: HTMLElement, at: Point): void;
}

/** Lets tiles in `grid` be dragged onto the canvas. Returns a function that stops it. */
export function bindTileDrag(grid: HTMLElement, options: TileDragOptions): () => void {
  const { container, ui, editor } = options;
  const doc = grid.ownerDocument;
  let press: { tile: HTMLElement; src: string; id: number; x: number; y: number } | null = null;
  let ghost: HTMLImageElement | null = null;
  // The click that follows a drag is not a click on the tile.
  let swallowClick = false;

  const end = () => {
    ghost?.remove();
    ghost = null;
    press = null;
  };

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const tile = options.tileAt(event.target);
    if (!tile || tile.getAttribute('aria-disabled') === 'true') return;
    // Its picture now: once the panel is drawn again, a new tile has it.
    const src = options.picture(tile);
    press = { tile, src, id: event.pointerId, x: event.clientX, y: event.clientY };
    // Moves keep coming here once the pointer leaves the panel.
    tile.setPointerCapture?.(event.pointerId);
  };
  const onMove = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.id) return;
    if (!ghost) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_START) return;
      ghost = doc.createElement('img');
      ghost.className = 'devella-library-ghost';
      ghost.alt = '';
      // A picture of the document may have come in since the press.
      const src = press.src || options.picture(press.tile);
      if (src) ghost.src = src;
      ui.append(ghost);
    }
    ghost.style.left = `${event.clientX}px`;
    ghost.style.top = `${event.clientY}px`;
  };
  const onUp = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.id) return;
    const { tile } = press;
    const dragged = ghost !== null;
    end();
    if (!dragged) return;
    swallowClick = true;
    if (overCanvas(event.clientX, event.clientY)) drop(tile, event.clientX, event.clientY);
  };
  const onCancel = () => end();
  const onClick = (event: MouseEvent) => {
    if (!swallowClick) return;
    swallowClick = false;
    event.stopPropagation();
    event.preventDefault();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && ghost) {
      event.stopPropagation();
      end();
    }
  };

  const overCanvas = (x: number, y: number): boolean => {
    const root = container.getRootNode() as Document | ShadowRoot;
    const hit = root.elementFromPoint?.(x, y) ?? null;
    if (!hit || !container.contains(hit)) return false;
    // Over the UI's own parts (panels, bars, menus) is not over the canvas.
    return !(ui.contains(hit) && hit !== ui);
  };
  const drop = (tile: HTMLElement, x: number, y: number) => {
    const box = container.getBoundingClientRect();
    const view = editor.getViewport();
    options.drop(tile, {
      x: (x - box.left - view.x) / view.zoom,
      y: (y - box.top - view.y) / view.zoom,
    });
  };

  grid.addEventListener('pointerdown', onDown);
  grid.addEventListener('pointermove', onMove);
  grid.addEventListener('pointerup', onUp);
  grid.addEventListener('pointercancel', onCancel);
  grid.addEventListener('click', onClick, true);
  grid.addEventListener('keydown', onKey, true);
  return () => {
    end();
    grid.removeEventListener('pointerdown', onDown);
    grid.removeEventListener('pointermove', onMove);
    grid.removeEventListener('pointerup', onUp);
    grid.removeEventListener('pointercancel', onCancel);
    grid.removeEventListener('click', onClick, true);
    grid.removeEventListener('keydown', onKey, true);
  };
}
