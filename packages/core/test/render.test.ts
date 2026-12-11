import { describe, expect, test } from 'vitest';
import {
  createDocumentStore,
  type Document,
  type Element,
  renderScene,
  type Sheet,
  toSvgString,
} from '../src';
import { roughBox } from '../src/model/geometry';
import { elementRenderers, sceneOrder } from '../src/render/scene';
import { h } from '../src/render/svg';
import { SceneView } from '../src/render/view';
import { FakeDocument, type FakeElement } from './fake-dom';
import { example, line, rect } from './fixtures';

const ctx = { idPrefix: 't' };

const sheet = (id: string, x: number, color = '#fffdf9'): Sheet => ({
  id,
  name: id,
  x,
  y: 0,
  width: 400,
  height: 300,
  paper: { color, template: 'blank', spacing: 32, lineColor: '#ccc' },
  order: 0,
});

const on = (sheetId: string | null, el: Element, z = 0): Element => ({
  ...el,
  parentId: sheetId,
  z,
});

const doc = (sheets: Sheet[], elements: Element[]): Document => ({
  ...(structuredClone(example) as Document),
  // The example is a notebook; these tests place sheets themselves.
  layout: { mode: 'free', notebookGap: 48 },
  sheets,
  elements,
});

describe('SVG nodes', () => {
  test('serialize with escaping, short numbers, and without empty parts', () => {
    const node = h('g', { 'data-x': 'a"<b>&', x: 1 / 3, y: -0, skip: undefined }, [
      'Tom & <Jerry>',
      null,
      false,
      h('rect', { width: 10.005 }),
    ]);
    expect(toSvgString(node)).toBe(
      '<g data-x="a&quot;&lt;b&gt;&amp;" x="0.33" y="0">Tom &amp; &lt;Jerry&gt;<rect width="10.01"/></g>',
    );
  });
});

describe('the scene', () => {
  test('sheets in order with their elements by z, then loose elements above them', () => {
    const d = doc(
      [sheet('b', 500), sheet('a', 0)],
      [
        on('a', rect('a2', 0, 0), 2),
        on(null, rect('free2', 0, 0), 1),
        on('a', rect('a1', 0, 0), 1),
        on('b', rect('b1', 0, 0), 0),
        on(null, rect('free1', 0, 0), 0),
        on('a', rect('a3', 0, 0), 2), // same z as a2: keeps document order
      ],
    );
    const order = sceneOrder(createDocumentStore(d).document);
    expect(order.sheets.map((s) => [s.sheet.id, s.elements.map((el) => el.id)])).toEqual([
      ['b', ['b1']],
      ['a', ['a1', 'a2', 'a3']],
    ]);
    expect(order.loose.map((el) => el.id)).toEqual(['free1', 'free2']);
  });

  test('renders to an SVG string without a DOM', () => {
    expect(typeof globalThis.document).toBe('undefined');
    const d = createDocumentStore(
      doc([sheet('s', 100, '#fff2b8')], [on('s', rect('r', 10, 20))]),
    ).document;
    const svg = toSvgString(renderScene(d, ctx));
    expect(svg).toContain('<g data-sheet="s" transform="translate(100 0)">');
    expect(svg).toContain('<clipPath id="t-clip-s"><rect width="400" height="300"/></clipPath>');
    expect(svg).toContain('<rect class="paper" width="400" height="300" fill="#fff2b8"/>');
    expect(svg).toContain(
      '<g clip-path="url(#t-clip-s)" style="--devella-ink:#2b2840"><g data-id="r">',
    );
    expect(svg).toContain('<g data-id="r"><g data-shape="rect" transform="translate(10 20)">');
  });

  test('types without a renderer get a placeholder; blocks turn, lines do not', () => {
    const turned = { ...rect('r', 0, 0, 100, 60), rotation: 30 };
    const turnedLine = { ...line('l', 0, 0, 50, 50), rotation: 30 };
    // A sticker this build has no art for.
    const unknown = { ...turned, id: 's', type: 'sticker', name: 'unicorn' } as Element;
    const star = { ...turned, id: 'st', type: 'sticker', name: 'star' } as Element;
    const d = createDocumentStore(doc([], [turned, turnedLine, unknown, star])).document;
    const svg = toSvgString(renderScene(d, ctx));
    expect(svg).toContain('<g transform="rotate(30 50 30)"><rect data-placeholder="sticker"');
    // A built-in sticker's art, stretched to its box and turned around its centre.
    expect(svg).toContain(
      '<g data-sticker="star" transform="rotate(30 50 30) translate(0 0) scale(1 0.6)">',
    );
    // A drawn shape turns inside its own frame.
    expect(svg).toContain('<g data-shape="rect" transform="translate(0 0) rotate(30 50 30)">');
    // A line is drawn from end to end and never turns.
    expect(svg).toContain('<g data-id="l"><g data-shape="arrow" data-route="straight">');
    expect(svg).toContain('d="M0 0L50 50');
    expect(svg).not.toContain('data-placeholder="shape"');
    expect(svg).not.toContain('rotate(30 25 25)');
  });

  test('point-based elements get a box around their points, offset by x and y', () => {
    const mark: Element = {
      id: 'h',
      type: 'highlight',
      parentId: null,
      x: 100,
      y: 50,
      rotation: 0,
      z: 0,
      locked: false,
      color: '#ffe066',
      size: 10,
      opacity: 0.5,
      points: [
        [0, 0],
        [40, 20],
      ],
    };
    expect(roughBox(mark)).toEqual({ x: 95, y: 45, width: 50, height: 30 });
    // Drawn for real (ink/render.ts): a see-through line at its x, y.
    const svg = toSvgString(renderScene(createDocumentStore(doc([], [mark])).document, ctx));
    expect(svg).toContain('data-ink="highlighter"');
    expect(svg).toContain('transform="translate(100 50)"');
  });

  test('a registered renderer replaces the placeholder', () => {
    elementRenderers.sticker = (el) => h('circle', { r: el.width / 2 });
    try {
      const sticker: Element = {
        ...rect('st', 0, 0),
        type: 'sticker',
        name: 'Star',
        width: 40,
        height: 40,
      } as Element;
      const svg = toSvgString(renderScene(createDocumentStore(doc([], [sticker])).document, ctx));
      expect(svg).toContain('<g data-id="st"><circle r="20"/></g>');
    } finally {
      delete elementRenderers.sticker;
    }
  });
});

describe('the scene view rebuilds only what changed', () => {
  function setup(d: Document) {
    const dom = new FakeDocument();
    const svg = dom.createElementNS('', 'svg');
    const view = new SceneView(svg as unknown as SVGSVGElement, ctx);
    const store = createDocumentStore(d);
    view.update(store.document);
    const node = (id: string) => svg.find('data-id', id)[0];
    const order = (layer: string) =>
      (svg.find('data-layer', layer)[0] as FakeElement)
        .descendants()
        .filter((el) => el.attributes.has('data-id'))
        .map((el) => el.getAttribute('data-id'));
    const sheetNode = (id: string) => svg.find('data-sheet', id)[0];
    return { svg, view, store, node, order, sheetNode, draw: () => view.update(store.document) };
  }

  test('a changed element is redrawn, the others keep their nodes', () => {
    const { store, node, draw } = setup(doc([], [rect('a', 0, 0), rect('b', 200, 0)]));
    const [a, b] = [node('a'), node('b')];
    store.change((d) =>
      d.updateElement('a', (el) => {
        el.x = 50;
      }),
    );
    draw();
    expect(node('b')).toBe(b);
    expect(node('a')).not.toBe(a);
    expect(a?.parentNode).toBeNull();
    expect(node('a')?.find('data-shape')[0]?.getAttribute('transform')).toBe('translate(50 0)');
  });

  test('restacking moves nodes without redrawing them; deleting removes them', () => {
    const { store, node, order, draw } = setup(
      doc([], [rect('a', 0, 0), { ...rect('b', 0, 0), z: 1 }, { ...rect('c', 0, 0), z: 2 }]),
    );
    const a = node('a');
    expect(order('loose')).toEqual(['a', 'b', 'c']);
    store.change((d) =>
      d.updateElement('a', (el) => {
        el.z = 5;
      }),
    );
    draw();
    expect(order('loose')).toEqual(['b', 'c', 'a']);
    store.change((d) => d.removeElements(['b']));
    draw();
    expect(order('loose')).toEqual(['c', 'a']);
    expect(node('b')).toBeUndefined();
    expect(a).not.toBe(node('a')); // z changed, so it was redrawn once
  });

  test('a sheet change redraws that sheet and its elements only', () => {
    const { store, node, sheetNode, draw } = setup(
      doc(
        [sheet('s1', 0), sheet('s2', 500)],
        [on('s1', rect('one', 0, 0)), on('s2', rect('two', 0, 0)), rect('free', 0, 0)],
      ),
    );
    const before = { s1: sheetNode('s1'), s2: sheetNode('s2'), one: node('one'), two: node('two') };
    store.change((d) =>
      d.updateSheet('s1', (s) => {
        s.paper.color = '#222222';
      }),
    );
    draw();
    expect(sheetNode('s1')).not.toBe(before.s1);
    expect(node('one')).not.toBe(before.one);
    expect(sheetNode('s1')?.find('data-id', 'one')).toHaveLength(1);
    expect(sheetNode('s2')).toBe(before.s2);
    expect(node('two')).toBe(before.two);
  });

  test('moving an element to another sheet puts it there', () => {
    const { store, sheetNode, draw } = setup(
      doc([sheet('s1', 0), sheet('s2', 500)], [on('s1', rect('a', 0, 0))]),
    );
    store.change((d) =>
      d.updateElement('a', (el) => {
        el.parentId = 's2';
      }),
    );
    draw();
    expect(sheetNode('s1')?.find('data-id', 'a')).toHaveLength(0);
    expect(sheetNode('s2')?.find('data-id', 'a')).toHaveLength(1);
  });

  test('a line is redrawn when a block it is attached to changes', () => {
    const { store, node, draw } = setup(
      doc(
        [],
        [
          rect('a', 0, 0),
          rect('b', 300, 0),
          { ...line('l', 100, 30, 300, 30), startBinding: { elementId: 'a' } },
          line('free', 0, 200, 50, 200),
        ],
      ),
    );
    const [l, free] = [node('l'), node('free')];
    store.change((d) =>
      d.updateElement('a', (el) => {
        el.y = 40;
      }),
    );
    draw();
    expect(node('l')).not.toBe(l);
    expect(node('free')).toBe(free);
  });

  test('pan and zoom change one transform and redraw nothing', () => {
    const { svg, store, node, draw } = setup(doc([], [rect('a', 0, 0)]));
    const a = node('a');
    store.setViewport({ x: 120, y: -30.456, zoom: 1.5 });
    draw();
    const world = svg.find('data-layer', 'world')[0];
    expect(world?.getAttribute('transform')).toBe('translate(120 -30.46) scale(1.5)');
    expect(node('a')).toBe(a);
  });

  test('the world has the desk-lines, sheets, loose, active and overlay layers in that order', () => {
    const { svg } = setup(doc([], []));
    const world = svg.find('data-layer', 'world')[0];
    expect(world?.children.map((g) => g.getAttribute('data-layer'))).toEqual([
      'desk-lines',
      'sheets',
      'loose',
      'active',
      'overlay',
    ]);
  });
});
