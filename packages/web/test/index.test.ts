import { type AssetStore, SCHEMA_VERSION as coreVersion, memoryAssetStore } from '@devella/core';
import { expect, test } from 'vitest';
import { latestAssets } from '../src/images/latest';
import {
  DevellaCanvas,
  defaultSvgSanitizer,
  defineDevellaCanvas,
  SCHEMA_VERSION,
  TAG_NAME,
} from '../src/index';

test('@devella/web exposes the core schema version', () => {
  expect(SCHEMA_VERSION).toBe(coreVersion);
});

test('keeps the fonts option for the editor, and checks it when set', () => {
  const element = new DevellaCanvas();
  expect(element.fonts).toBeUndefined();
  const fonts = [{ name: 'My Hand', url: '/fonts/my-hand.woff2' }];
  element.fonts = fonts;
  expect(element.fonts).toBe(fonts);
  expect(() => {
    element.fonts = [{ name: '', url: '/fonts/nameless.woff2' }];
  }).toThrow(TypeError);
  expect(element.fonts).toBe(fonts);
});

test('can be imported outside a browser without defining the element', () => {
  expect(TAG_NAME).toBe('devella-canvas');
  expect(typeof DevellaCanvas).toBe('function');
  expect(() => defineDevellaCanvas()).not.toThrow();
});

test('passes DOMPurify by default; a host may set its own but cannot turn sanitizing off', () => {
  const element = new DevellaCanvas();
  expect(element.svgSanitizer).toBe(defaultSvgSanitizer);
  const own = (svg: string) => svg;
  element.svgSanitizer = own;
  expect(element.svgSanitizer).toBe(own);
  element.svgSanitizer = undefined;
  expect(element.svgSanitizer).toBe(defaultSvgSanitizer);
  element.svgSanitizer = null;
  expect(element.svgSanitizer).toBe(defaultSvgSanitizer);
});

test('keeps the host’s fileSaver; null or undefined takes it away again', () => {
  const element = new DevellaCanvas();
  expect(element.fileSaver).toBeUndefined();
  const own = () => {};
  element.fileSaver = own;
  expect(element.fileSaver).toBe(own);
  element.fileSaver = null;
  expect(element.fileSaver).toBeUndefined();
  element.fileSaver = own;
  element.fileSaver = undefined;
  expect(element.fileSaver).toBeUndefined();
});

test('keeps the host’s asset store, checked when set; null or undefined takes it away again', () => {
  const element = new DevellaCanvas();
  expect(element.assets).toBeUndefined();
  const own = memoryAssetStore();
  element.assets = own;
  expect(element.assets).toBe(own);
  expect(() => {
    element.assets = { ...own, kind: 'r2' } as unknown as AssetStore;
  }).toThrow(TypeError);
  expect(element.assets).toBe(own);
  element.assets = null;
  expect(element.assets).toBeUndefined();
  element.assets = own;
  element.assets = undefined;
  expect(element.assets).toBeUndefined();
});

test('each call goes to the asset store set by then, with or without `retain`', async () => {
  const calls: string[] = [];
  const store = (name: string, kind: AssetStore['kind']): AssetStore => ({
    kind,
    put: async () => `${name}-ref`,
    get: async () => new Blob([name]),
  });
  const first = store('first', 'proxy');
  const second: AssetStore = {
    ...store('second', 'local'),
    retain: async (owner, used) => void calls.push(`${owner} ${[...used]}`),
  };
  let current = first;
  const latest = latestAssets(() => current);
  const meta = { hash: 'a', mime: 'image/webp', width: 1, height: 1 };
  expect(latest.kind).toBe('proxy');
  expect(await latest.put(new Blob(), meta)).toBe('first-ref');
  await latest.retain?.('doc', new Set(['a']));
  expect(calls).toEqual([]);
  current = second;
  expect(latest.kind).toBe('local');
  expect(await latest.put(new Blob(), meta)).toBe('second-ref');
  expect(await (await latest.get('x'))?.text()).toBe('second');
  await latest.retain?.('doc', new Set(['a']));
  expect(calls).toEqual(['doc a']);
});

test('outside a browser the default sanitizer refuses SVG instead of passing it through', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';
  expect(() => defaultSvgSanitizer(svg)).toThrow(
    expect.objectContaining({ problem: 'no-sanitizer' }),
  );
});

test('keeps the toolbar and ui options for the editor, copying ui', () => {
  const element = new DevellaCanvas();
  expect(element.toolbar).toBe(true);
  expect(element.ui).toBeUndefined();
  element.toolbar = false;
  expect(element.toolbar).toBe(false);
  const ui = { zoom: false };
  element.ui = ui;
  ui.zoom = true;
  expect(element.ui).toEqual({ zoom: false });
  element.ui = undefined;
  expect(element.ui).toBeUndefined();
});
