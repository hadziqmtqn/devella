import { expect, test } from 'vitest';

// Temporary: proves a failing test turns the CI check red (issue #2). Reverted in the next commit.
test('deliberately fails', () => {
  expect(1).toBe(2);
});
