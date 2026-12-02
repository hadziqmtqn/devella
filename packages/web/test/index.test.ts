import { SCHEMA_VERSION as coreVersion } from '@devella/core';
import { expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../src/index';

test('@devella/web exposes the core schema version', () => {
  expect(SCHEMA_VERSION).toBe(coreVersion);
});
