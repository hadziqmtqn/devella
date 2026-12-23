import { describe, expect, test } from 'vitest';
import { readReview, reviewComment, type SessionMessage } from './claude-review.ts';

const output = (content: string | { text?: string }[]): SessionMessage => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', content }] },
});
const result = (text: string, more: Partial<SessionMessage> = {}): SessionMessage => ({
  type: 'result',
  subtype: 'success',
  is_error: false,
  result: text,
  total_cost_usd: 0.41,
  ...more,
});

const FILES = ['packages/core/src/zoom.ts', 'e2e/zoom.spec.ts'];
const diffOf = (file: string) => `diff --git a/${file} b/${file}\nindex 1..2 100644\n@@ -1 +1 @@\n`;
const diff = output(FILES.map(diffOf).join(''));

const read = (...session: SessionMessage[]) => readReview(session, FILES);

describe('readReview', () => {
  test('reads the review and counts the files whose diff Claude saw', () => {
    const review = read(
      { type: 'system' },
      { type: 'user', message: { content: 'Review target: `283`' } },
      diff,
      result('No bugs found.\n'),
    );
    expect(review).toEqual({ text: 'No bugs found.', files: 2, seen: 2, cost: 0.41 });
  });

  test('counts the diff wherever Claude read it', () => {
    // A long diff is shown in part. Claude reads the rest from a file, with line numbers.
    const preview = output(`Full output saved to: b1.txt\n${diffOf('e2e/zoom.spec.ts')}`);
    const rest = output([{ text: `     1\t${diffOf('packages/core/src/zoom.ts')}` }, {}]);
    expect(read(preview, result('Fine.')).seen).toBe(1);
    expect(read(preview, rest, result('Fine.')).seen).toBe(2);
    expect(read(output(diffOf('README.md')), diff, result('Fine.')).seen).toBe(2);
  });

  test('refuses a session that did not read the diff', () => {
    const clean = result('No issues found.');
    const reason = 'did not read the diff of the pull request: No issues found.';
    expect(() => read(clean)).toThrow(reason);
    expect(() => read(output('GraphQL: Resource not accessible'), clean)).toThrow(reason);
    expect(() => read(output(FILES.join('\n')), clean)).toThrow(reason);
    expect(() => read(output(diffOf('README.md')), clean)).toThrow(reason);
  });

  // What the check used to pass: the agents that review were still at work (#289).
  test('refuses a session that ended before its agents did', () => {
    const subagent_stats = { spawned: 2, completed: 1, failed: 0 };
    const waiting = result('I will wait for them.', { subagent_stats });
    expect(() => read(diff, waiting)).toThrow('1 of its agents at work: I will wait for them.');
  });

  test('takes the last result, the one after the agents came back', () => {
    const early = result('I will wait.', {
      subagent_stats: { spawned: 3, completed: 0, failed: 0 },
    });
    const late = result('One bug.', {
      subagent_stats: { spawned: 3, completed: 1, failed: 1, killed: { parent: 1 } },
    });
    expect(read(diff, early, late).text).toBe('One bug.');
  });

  test('says why Claude Code stopped', () => {
    const limit = result("You've hit your limit", { is_error: true });
    expect(() => read(limit)).toThrow("an error: You've hit your limit");
    const crash = { type: 'result', subtype: 'error_during_execution' };
    expect(() => read(diff, crash)).toThrow('an error: error_during_execution');
    expect(() => read(diff)).toThrow('without a result');
    expect(() => read()).toThrow('without a result');
    expect(() => read(diff, result(' '))).toThrow('wrote nothing');
  });
});

describe('reviewComment', () => {
  const at = (text: string) =>
    reviewComment({ text, files: 5, seen: 4, cost: 0.41 }, '32a386ad', 'https://code.test/m1');

  test('names the commit and links the places in the code', () => {
    const comment = at('1. `packages/core/src/ui/zoom/collapse.ts:46`: the popover stays open.');
    expect(comment).toContain("**Claude's review** of 32a386ad\n");
    expect(comment).toContain(
      '1. [`packages/core/src/ui/zoom/collapse.ts:46`](https://code.test/m1/packages/core/src/ui/zoom/collapse.ts#L46): the popover',
    );
  });

  test('leaves other code alone', () => {
    expect(at('`color-scheme:only` and `a.ts`')).toContain('\n`color-scheme:only` and `a.ts`\n');
  });

  test('says how much of the pull request Claude read', () => {
    expect(at('Fine.')).toContain('Claude read the diff of 4 out of 5 changed files.');
  });
});
