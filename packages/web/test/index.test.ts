import { SCHEMA_VERSION as coreVersion } from '@devella/core';
import { expect, test } from 'vitest';
import { DevellaCanvas, defineDevellaCanvas, SCHEMA_VERSION, TAG_NAME } from '../src/index';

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
