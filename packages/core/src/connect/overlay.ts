// What connecting shows in the selection overlay: the + buttons of the selected block, and while
// one is dragged, a dashed preview of the connector to the block it will join or to the pointer.
// The preview is the connector as the line module (#15) will route it. World coordinates, every
// size divided by the zoom so it keeps its screen size.

import { placeLine } from '../lines/attach';
import { linePaths } from '../lines/paths';
import { documentScene } from '../lines/sync';
import type { Document, Element, ShapeElement } from '../model';
import type { Origin, Point } from '../model/geometry';
import { h, num, type SvgNode } from '../render/svg';
import { elementsById } from '../selection/hit';
import type { Frozen } from '../store';
import { PLUS_RADIUS, plusPoints } from './handles';

const SELECT = '#007aff';

/** A + button being dragged: from block `from`, to block `to` or else world point `at`. */
export interface ConnectPreview {
  from: string;
  to?: string;
  at: Point;
}

/** The + buttons of `el` (none when it can't have connected blocks). */
export function plusNodes(el: Frozen<Element>, origin: Origin, z: number): SvgNode[] {
  const k = 3.4 / z;
  return plusPoints(el, origin, z).map(({ side, at }) =>
    h('g', { 'data-connect': side }, [
      h('circle', {
        cx: at.x,
        cy: at.y,
        r: num(PLUS_RADIUS / z),
        fill: '#ffffff',
        stroke: SELECT,
        'stroke-opacity': 0.55,
        'stroke-width': num(1.2 / z),
      }),
      h('path', {
        fill: 'none',
        stroke: SELECT,
        'stroke-width': num(1.6 / z),
        'stroke-linecap': 'round',
        d: `M${num(at.x - k)} ${num(at.y)}H${num(at.x + k)}M${num(at.x)} ${num(at.y - k)}V${num(at.y + k)}`,
      }),
    ]),
  );
}

/** The dashed connector `preview` stands for; null when its block is gone. */
export function previewNode(
  doc: Frozen<Document>,
  preview: ConnectPreview,
  z: number,
): SvgNode | null {
  const byId = elementsById(doc);
  if (!byId.get(preview.from)) return null;
  const to = preview.to !== undefined && byId.get(preview.to) ? preview.to : undefined;
  // A connector on the canvas with its free end at the pointer: the line module routes it.
  const line: ShapeElement = {
    id: 'connect-preview',
    type: 'shape',
    shape: 'line',
    parentId: null,
    x: preview.at.x,
    y: preview.at.y,
    width: 0,
    height: 0,
    rotation: 0,
    z: 0,
    locked: false,
    stroke: SELECT,
    fill: null,
    strokeStyle: 'neat',
    wobble: 0,
    seed: 1,
    route: 'smooth',
    startBinding: { elementId: preview.from },
  };
  if (to) line.endBinding = { elementId: to };
  const place = placeLine(line, documentScene(doc));
  const { body } = linePaths({ ...line, ...place });
  return h('path', {
    'data-connect-preview': to ?? '',
    d: body,
    fill: 'none',
    stroke: SELECT,
    'stroke-width': num(2 / z),
    'stroke-linecap': 'round',
    'stroke-dasharray': `${num(5 / z)} ${num(4 / z)}`,
  });
}
