import { SCHEMA_VERSION as coreVersion } from '@devella/core';
import { expect, test } from 'vitest';
import { DevellaCanvas, defineDevellaCanvas, SCHEMA_VERSION, TAG_NAME } from '../src/index';

test('@devella/web exposes the core schema version', () => {
  expect(SCHEMA_VERSION).toBe(coreVersion);
});

test('can be imported outside a browser without defining the element', () => {
  expect(TAG_NAME).toBe('devella-canvas');
  expect(typeof DevellaCanvas).toBe('function');
  expect(() => defineDevellaCanvas()).not.toThrow();
});
