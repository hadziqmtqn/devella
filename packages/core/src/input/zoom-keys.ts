// The zoom keys (shortcuts/view.ts) on the editor's container: they zoom the canvas instead of
// the browser's page, while focus is in this editor, typing included.

import { viewAction } from '../shortcuts/view';

export interface ZoomKeyActions {
  zoomBy(factor: number): void;
  zoomTo(zoom: number): void;
}

/** One step of the zoom keys and the zoom bar's − and +. */
export const ZOOM_STEP = 1.2;

/** Listens on `target`. Returns a function that stops. */
export function bindZoomKeys(target: HTMLElement, actions: ZoomKeyActions): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    const action = viewAction(event);
    if (!action) return;
    event.preventDefault();
    if (action === 'zoomIn') actions.zoomBy(ZOOM_STEP);
    else if (action === 'zoomOut') actions.zoomBy(1 / ZOOM_STEP);
    else actions.zoomTo(1);
  };
  target.addEventListener('keydown', onKey as EventListener, true);
  return () => target.removeEventListener('keydown', onKey as EventListener, true);
}
