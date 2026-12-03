// Elements outside a sheet on a dark canvas: every block draws its colours through the palette,
// the export (renderScene) and the live view pick the same one, and switching the canvas colour or
// the theme redraws loose elements only.

import { describe, expect, test } from 'vitest';
import {
  AS_CHOSEN,
  createDocumentStore,
  DARK_CANVAS,
  type Document,
  type Element,
  INK,
  type NoteElement,
  type RenderContext,
  renderScene,
  type ShapeElement,
  type Sheet,
  type TextElement,
  type TodoElement,
  toSvgString,
} from '../src';
import { renderElement } from '../src/render/scene';
import { SceneView } from '../src/render/view';
import { FakeDocument, type FakeElement, FakeEventTarget } from './fake-dom';
import { example, rect, style, table } from './fixtures';

const ctx: RenderContext = { idPrefix: 'd' };
const PINK = '#ffc9c9';
const RED = '#e03131';
const DARK_DESK = '#1e1d2b';

const sheet: Sheet = {
  id: 's',
  name: 'Page',
  x: 0,
  y: 0,
  width: 400,
  height: 300,
  paper: { color: '#fffdf9', template: 'blank', spacing: 32, lineColor: '#ccc' },
  order: 0,
};

const shape = (id: string, extra: Partial<ShapeElement> = {}): ShapeElement => ({
  ...rect(id, 20, 20, 120, 80),
  fill: PINK,
  ...extra,
});

const note = (extra: Partial<NoteElement> = {}): NoteElement => ({
  id: 'n',
  type: 'note',
  parentId: null,
  x: 0,
  y: 0,
  rotation: 0,
  z: 0,
  locked: false,
  text: 'Call',
  style,
  width: 200,
  minHeight: 100,
  color: '#fff3bf',
  padding: 20,
  ...extra,
});

const todo = (extra: Partial<TodoElement> = {}): TodoElement => ({
  id: 'list',
  type: 'todo',
  parentId: null,
  x: 0,
  y: 0,
  rotation: 0,
  z: 0,
  locked: false,
  title: 'Groceries',
  items: [{ text: 'Milk', done: false }],
  width: 280,
  color: '#d0ebff',
  style,
  checkStyle: 'bullet',
  ...extra,
});

const text = (extra: Partial<TextElement> = {}): TextElement => ({
  id: 't',
  type: 'text',
  parentId: null,
  x: 0,
  y: 0,
  rotation: 0,
  z: 0,
  locked: false,
  text: 'Hello',
  style: { ...style, color: '#2b2840' },
  width: 100,
  autoWidth: false,
  ...extra,
});

const doc = (elements: Element[], color: string | null = DARK_DESK): Document => ({
  ...(structuredClone(example) as Document),
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color, template: 'blank' },
  sheets: [sheet],
  elements,
});

const svgOf = (el: Element, palette = DARK_CANVAS) => {
  const [drawn] = createDocumentStore(doc([el])).document.elements;
  if (!drawn) throw new Error('no element');
  return toSvgString(renderElement(drawn, ctx, palette));
};

// The SVG of the loose layer and of the sheets, apart.
function layers(d: Document, theme?: 'light' | 'dark') {
  const svg = toSvgString(renderScene(createDocumentStore(d).document, ctx, theme));
  const at = svg.indexOf('data-layer="loose"');
  return { sheets: svg.slice(0, at), loose: svg.slice(at) };
}

describe('drawing on a dark canvas', () => {
  test('a loose shape gets the dark tone; the same shape on a sheet keeps its colours', () => {
    const { sheets, loose } = layers(
      doc([shape('paper', { parentId: 's', stroke: RED }), shape('loose', { stroke: RED })]),
    );
    expect(sheets).toContain(`fill="${PINK}"`);
    expect(sheets).toContain(`stroke="${RED}"`);
    expect(loose).toContain(`data-tone="dark"`);
    expect(loose).toContain(`fill="${DARK_CANVAS.fill(PINK)}"`);
    expect(loose).toContain(`stroke="${DARK_CANVAS.ink(RED)}"`);
    expect(loose).not.toContain(PINK);
  });

  test('without a canvas colour the theme decides; an export defaults to the light theme', () => {
    const d = doc([shape('loose')], null);
    expect(layers(d).loose).toContain(`fill="${PINK}"`);
    expect(layers(d, 'light').loose).toContain(`style="--devella-ink:${INK.dark}"`);
    const dark = layers(d, 'dark').loose;
    expect(dark).toContain(`fill="${DARK_CANVAS.fill(PINK)}"`);
    expect(dark).toContain(`style="--devella-ink:${INK.light}"`);
    // A light canvas colour wins over a dark theme.
    expect(layers(doc([shape('loose')], '#fffdf9'), 'dark').loose).toContain(`fill="${PINK}"`);
  });

  test('a pattern fill gets the dark base and lines; labels lighten', () => {
    const hatched = svgOf(shape('h', { fillStyle: 'hachure' }));
    expect(hatched).toContain(`fill="${DARK_CANVAS.patternBase(PINK)}"`);
    expect(hatched).toContain(`stroke="${DARK_CANVAS.patternLine(PINK)}"`);
    const dots = svgOf(shape('d', { fillStyle: 'dots' }));
    expect(dots).toContain(`fill="${DARK_CANVAS.patternLine(PINK)}"`);

    const label = { text: 'Hi', verticalAlign: 'middle' as const, style };
    // Automatic: light on the dark tone, whether solid or a pattern (dark on paper).
    expect(svgOf(shape('a', { label }))).toContain(`fill="${INK.light}"`);
    expect(svgOf(shape('a', { label, fillStyle: 'cross' }))).toContain(`fill="${INK.light}"`);
    expect(svgOf(shape('a', { label }), AS_CHOSEN)).toContain(`fill="${INK.dark}"`);
    // A chosen dark ink is lightened.
    const red = { ...label, style: { ...style, color: RED } };
    expect(svgOf(shape('a', { label: red }))).toContain(`fill="${DARK_CANVAS.ink(RED)}"`);
    // Automatic outlines keep following `--devella-ink`.
    expect(svgOf(shape('a'))).toContain('stroke:var(--devella-ink');
  });

  test('a sticky note turns into a dark card with light automatic ink', () => {
    const dark = svgOf(note());
    expect(dark).toContain(`fill="${DARK_CANVAS.fill('#fff3bf')}"`);
    expect(dark).toContain(`fill="${INK.light}"`);
    const chosen = svgOf(note(), AS_CHOSEN);
    expect(chosen).toContain('fill="#fff3bf"');
    expect(chosen).toContain(`fill="${INK.dark}"`);
    const inked = svgOf(note({ style: { ...style, color: RED } }));
    expect(inked).toContain(`fill="${DARK_CANVAS.ink(RED)}"`);
  });

  test('a to-do card turns dark, its text and checkboxes light', () => {
    const dark = svgOf(todo());
    expect(dark).toContain(`fill="${DARK_CANVAS.fill('#d0ebff')}"`);
    expect(dark).toContain(`stroke="${INK.light}"`); // the empty round checkbox
    expect(dark).not.toContain(`fill="${INK.dark}"`);
    expect(svgOf(todo(), AS_CHOSEN)).toContain('fill="#d0ebff"');
  });

  test('a table gets a dark header row, light header text and a lightened outline', () => {
    const t = { ...table('tb', 0, 0), stroke: RED };
    const dark = svgOf(t);
    expect(dark).toContain(`fill="${DARK_CANVAS.fill('#e8f3ff')}"`);
    expect(dark).toContain(`stroke="${DARK_CANVAS.ink(RED)}"`);
    expect(dark).toContain(`fill="${INK.light}"`);
    const chosen = svgOf(t, AS_CHOSEN);
    expect(chosen).toContain('fill="#e8f3ff"');
    expect(chosen).toContain(`stroke="${RED}"`);
  });

  test('dark text is lightened; automatic text keeps following the canvas ink', () => {
    expect(svgOf(text())).toContain(`fill="${DARK_CANVAS.ink('#2b2840')}"`);
    expect(svgOf(text(), AS_CHOSEN)).toContain('fill="#2b2840"');
    expect(svgOf(text({ style }))).toContain('fill:var(--devella-ink');
  });
});

// A window whose theme the test switches: the desk colour behind the canvas follows it, and the
// system theme and `data-theme` changes are reported as a browser would.
function themedView(d: Document) {
  const dom = new FakeDocument();
  let dark = false;
  const scheme = new FakeEventTarget();
  const observers: (() => void)[] = [];
  const win = {
    matchMedia: () => scheme,
    getComputedStyle: () => ({ backgroundColor: dark ? 'rgb(27, 25, 38)' : 'rgb(239, 238, 245)' }),
    MutationObserver: class {
      constructor(callback: () => void) {
        observers.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  };
  dom.defaultView = win as unknown as FakeEventTarget;
  const svg = Object.assign(dom.createElementNS('', 'svg'), { isConnected: true, nodeType: 1 });
  const view = new SceneView(svg as unknown as SVGSVGElement, ctx);
  const store = createDocumentStore(d);
  view.update(store.document);
  const node = (id: string) => svg.find('data-id', id)[0] as FakeElement;
  const fill = (id: string) => node(id).find('data-fill')[0]?.getAttribute('fill');
  const loose = () => svg.find('data-layer', 'loose')[0] as FakeElement;
  return {
    view,
    store,
    node,
    fill,
    loose,
    draw: () => view.update(store.document),
    canvas: (color: string | null) =>
      store.change((draft) => draft.set('canvas', { color, template: 'blank' })),
    system(next: boolean) {
      dark = next;
      scheme.dispatch({ type: 'change' });
    },
    attribute(next: boolean) {
      dark = next;
      for (const callback of observers) callback();
    },
  };
}

describe('the live view on a dark canvas', () => {
  const elements = () => [shape('paper', { parentId: 's' }), shape('loose'), note({ id: 'n' })];

  test('a dark canvas colour redraws loose elements only, and a light one restores them', () => {
    const v = themedView(doc(elements(), null));
    const [paper, loose, card] = [v.node('paper'), v.node('loose'), v.node('n')];
    expect(v.fill('loose')).toBe(PINK);
    expect(v.loose().getAttribute('data-tone')).toBe('light');

    v.canvas(DARK_DESK);
    v.draw();
    expect(v.loose().getAttribute('data-tone')).toBe('dark');
    expect(v.fill('loose')).toBe(DARK_CANVAS.fill(PINK));
    expect(v.node('loose')).not.toBe(loose);
    expect(v.node('n')).not.toBe(card);
    expect(v.node('paper')).toBe(paper);
    expect(v.fill('paper')).toBe(PINK);

    // Another dark colour changes no tone: nothing is drawn again.
    const darkNode = v.node('loose');
    v.canvas('#101018');
    v.draw();
    expect(v.node('loose')).toBe(darkNode);

    v.canvas('#fffdf9');
    v.draw();
    expect(v.fill('loose')).toBe(PINK);
    expect(v.node('paper')).toBe(paper);
  });

  test('a canvas without a colour follows the theme as it changes, as the export does', () => {
    const v = themedView(doc(elements(), null));
    const paper = v.node('paper');
    v.system(true);
    // Drawn again at once, without a document change.
    expect(v.loose().getAttribute('data-tone')).toBe('dark');
    expect(v.fill('loose')).toBe(DARK_CANVAS.fill(PINK));
    expect(v.node('paper')).toBe(paper);
    const exported = layers(v.store.document as Document, 'dark').loose;
    expect(exported).toContain(`fill="${v.fill('loose')}"`);

    v.attribute(false); // `data-theme="light"` on the canvas
    expect(v.loose().getAttribute('data-tone')).toBe('light');
    expect(v.fill('loose')).toBe(PINK);
    expect(v.node('paper')).toBe(paper);
  });

  test('with a canvas colour of its own, a theme switch draws nothing again', () => {
    const v = themedView(doc(elements(), '#fffdf9'));
    const loose = v.node('loose');
    v.system(true);
    expect(v.node('loose')).toBe(loose);
    expect(v.fill('loose')).toBe(PINK);
  });
});
