// The panel's rows for shapes and lines, the prototype's: Shape, Edges, Fill style, Line type,
// Line start, Line end, Line shape (with the hint about the middle dot), Stroke style and Sloppiness. Pure.

import { LINE_HEADS } from '../../../lines/heads';
import type { LineRoute } from '../../../model';
import type { BoxShapeKind, FillStyle } from '../../../shapes/paths';
import type { PropScope } from '../../props/scope';
import { hintRow, type PanelRow } from '../model';
import { propRow } from './common';

const BOXES: readonly BoxShapeKind[] = ['rect', 'ellipse', 'diamond'];
const FILL_STYLES: readonly FillStyle[] = ['solid', 'hachure', 'cross', 'dots'];
const ROUTES: readonly LineRoute[] = ['straight', 'curve', 'elbow', 'smooth'];

/** Rectangle, ellipse or diamond, for selected shapes. */
export function shapeKindRow(scope: PropScope): PanelRow | null {
  const { t } = scope;
  if (!scope.has('box') || scope.kind !== 'selection') return null;
  const options = BOXES.map((shape) => ({
    value: shape,
    label: t(`menu.kind.${shape}`),
    face: { icon: shape },
  }));
  return propRow(scope, 'shapeKind', 'shape', t('panel.shape'), options);
}

/** Sharp or round corners, when a selected shape is a rectangle (or the rectangle tool). */
export function edgesRow(scope: PropScope): PanelRow | null {
  const { t } = scope;
  const rect =
    scope.kind === 'selection'
      ? scope.elements.some((el) => el.type === 'shape' && el.shape === 'rect')
      : scope.tool === 'rect';
  if (!rect) return null;
  const options = (['sharp', 'round'] as const).map((edges) => ({
    value: edges,
    label: t(`panel.edges.${edges}Tip`),
    face: { icon: `edge-${edges}` as const, text: t(`menu.edges.${edges}`) },
  }));
  return propRow(scope, 'edges', 'edges', t('menu.edges'), options);
}

/** How a filled shape is filled, when a shape has a background. */
export function fillStyleRow(scope: PropScope): PanelRow | null {
  const { t } = scope;
  if (!scope.has('box')) return null;
  const filled =
    scope.kind === 'selection'
      ? scope.elements.some(
          (el) => el.type === 'shape' && el.fill !== null && el.fill !== undefined,
        )
      : Boolean(scope.value('fill'));
  if (!filled) return null;
  const options = FILL_STYLES.map((style) => ({
    value: style,
    label: t(`menu.fillStyle.${style}`),
    face: { icon: `fill-${style}` as const },
  }));
  return propRow(scope, 'fillStyle', 'fill-style', t('menu.fillStyle'), options);
}

/** Line or arrow, for selected lines. */
export function lineTypeRow(scope: PropScope): PanelRow | null {
  const { t } = scope;
  if (!scope.has('line') || scope.kind !== 'selection') return null;
  const options = (['line', 'arrow'] as const).map((kind) => ({
    value: kind,
    label: t(`panel.lineType.${kind}Tip`),
    face: { icon: kind, text: t(`menu.kind.${kind}`) },
  }));
  return propRow(scope, 'lineKind', 'line-type', t('panel.lineType'), options);
}

/** What is at each end of selected lines: nothing, an arrowhead or a crow's foot. */
export function lineHeadRows(scope: PropScope): PanelRow[] {
  const { t } = scope;
  if (!scope.has('line') || scope.kind !== 'selection') return [];
  return (['start', 'end'] as const).map((side) => {
    const options = LINE_HEADS.map((head) => ({
      value: head,
      label: t(`panel.lineHead.${head}`),
      face: { icon: head === 'none' ? ('head-none' as const) : (`head-${side}-${head}` as const) },
    }));
    return propRow(
      scope,
      `${side}Head`,
      `${side}-head`,
      side === 'start' ? t('panel.startHead') : t('panel.endHead'),
      options,
    );
  });
}

/** Straight, curved, elbow or S-curve; then, for selected lines not all S-curves, the hint. */
export function lineShapeRows(scope: PropScope): PanelRow[] {
  const { t } = scope;
  if (!scope.has('line')) return [];
  const options = ROUTES.map((route) => ({
    value: route,
    label: t(`panel.lineShapeTip.${route}`),
    face: { text: t(`menu.lineShape.${route}`) },
  }));
  const rows = [propRow(scope, 'route', 'route', t('menu.lineShape'), options)];
  if (scope.kind === 'selection' && scope.value('route') !== 'smooth') {
    rows.push(hintRow('curve-hint', t('panel.curveHint')));
  }
  return rows;
}

const DASH_ICONS = { solid: 'dash-solid', dashed: 'dash-dashed', dotted: 'dash-dotted' } as const;

export function strokeStyleRow(scope: PropScope): PanelRow | null {
  const { t } = scope;
  if (!scope.has('box') && !scope.has('line')) return null;
  const options = (['solid', 'dashed', 'dotted'] as const).map((dash) => ({
    value: dash,
    label: t(`menu.strokeStyle.${dash}`),
    face: { icon: DASH_ICONS[dash] },
  }));
  return propRow(scope, 'strokeDash', 'stroke-style', t('menu.strokeStyle'), options);
}

export function sloppinessRow(scope: PropScope): PanelRow | null {
  const { t, has } = scope;
  if (!has('box') && !has('line') && !has('table')) return null;
  const options = (['neat', 'hand'] as const).map((style) => ({
    value: style,
    label: t(`panel.sloppiness.${style}Tip`),
    face: { icon: style, text: t(`menu.sloppiness.${style}`) },
  }));
  return propRow(scope, 'strokeStyle', 'sloppiness', t('menu.sloppiness'), options);
}
