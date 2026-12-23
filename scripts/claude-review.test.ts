import { describe, expect, test } from 'vitest';
import { readReview, reviewComment, type SessionMessage } from './claude-review.ts';

const task = (summary: string, status: string): SessionMessage => ({
  type: 'system',
  subtype: 'task_notification',
  summary,
  status,
});
const output = (content: string | { text?: string }[]): SessionMessage => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', content }] },
});
const result = (
  text: string,
  subagent_stats?: SessionMessage['subagent_stats'],
): SessionMessage => ({
  type: 'result',
  subtype: 'success',
  result: text,
  total_cost_usd: 0.41,
  subagent_stats,
});

const FILES = ['packages/core/src/zoom.ts', 'e2e/zoom.spec.ts'];
const diffOf = (file: string) => `diff --git a/${file} b/${file}\nindex 1..2 100644\n@@ -1 +1 @@\n`;
const diff = output(FILES.map(diffOf).join(''));
const finished = task('/code-review', 'completed');

const read = (...session: SessionMessage[]) => readReview(session, FILES);

describe('readReview', () => {
  test('reads the review and counts the files whose diff Claude saw', () => {
    const review = read(
      { type: 'user', message: { content: 'Review target: `283`' } },
      diff,
      finished,
      result('No bugs found.\n'),
    );
    expect(review).toEqual({ text: 'No bugs found.', files: 2, seen: 2, cost: 0.41 });
  });

  test('counts the diff wherever Claude read it', () => {
    // A long diff is shown in part. Claude reads the rest from a file, with line numbers.
    const preview = output(`Full output saved to: b1.txt\n${diffOf('e2e/zoom.spec.ts')}`);
    const rest = output([{ text: `     1\t${diffOf('packages/core/src/zoom.ts')}` }, {}]);
    const end = [finished, result('Fine.')];
    expect(read(preview, ...end).seen).toBe(1);
    expect(read(preview, rest, ...end).seen).toBe(2);
    expect(read(output(diffOf('README.md')), diff, ...end).seen).toBe(2);
  });

  test('counts a name that git puts in quotes', () => {
    const header = output('diff --git "a/docs/caf\\303\\251.md" "b/docs/caf\\303\\251.md"\n');
    const session = [header, finished, result('Fine.')];
    expect(readReview(session, ['"docs/caf\\303\\251.md"']).seen).toBe(1);
  });

  // A review that fails half-way leaves a session that looks fine, down to `subtype: 'success'`.
  test('refuses a review that failed', () => {
    const limit = result("You've hit your 5-hour limit");
    const reason = "did not finish the review: You've hit your 5-hour limit";
    expect(() => read(diff, task('/code-review', 'failed'), limit)).toThrow(reason);
    expect(() => read(diff, task('Run the tests', 'completed'), limit)).toThrow(reason);
    expect(() => read(limit)).toThrow(reason);
    expect(() => read(diff, finished, { ...limit, is_error: true })).toThrow(reason);
    expect(() => read(diff, finished, result(' '))).toThrow('it gave no answer');
    expect(() => read(diff)).toThrow('it gave no answer');
    expect(() => read()).toThrow('it gave no answer');
  });

  test('refuses a review of something else than the diff', () => {
    const end = [finished, result('No issues found.')];
    const reason = 'did not read the diff of the pull request: No issues found.';
    expect(() => read(...end)).toThrow(reason);
    expect(() => read(output('GraphQL: Resource not accessible'), ...end)).toThrow(reason);
    expect(() => read(output(FILES.join('\n')), ...end)).toThrow(reason);
    expect(() => read(output(diffOf('README.md')), ...end)).toThrow(reason);
    const other = result('Could not read GitHub pull request 283: this is of the branch instead.');
    expect(() => read(diff, finished, other)).toThrow('did not read the diff');
  });

  // What the check used to pass: the agents that review were still at work (#289).
  test('refuses a review that ended before its agents did', () => {
    const waiting = result('I will wait for them.', { spawned: 2, completed: 1, failed: 0 });
    const reason = '1 of its agents at work: I will wait for them.';
    expect(() => read(diff, finished, waiting)).toThrow(reason);
  });

  test('takes the last result, the one after the agents came back', () => {
    const early = result('I will wait.', { spawned: 3, completed: 0, failed: 0 });
    const stats = { spawned: 3, completed: 1, failed: 1, killed: { parent: 1 } };
    expect(read(diff, early, finished, result('One bug.', stats)).text).toBe('One bug.');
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
    const code = '`color-scheme:only`, `a.ts:3`, `e2e/a.ts` and `/tmp/a.ts:3`';
    expect(at(code)).toContain(`\n${code}\n`);
  });

  test('says how much of the pull request Claude read', () => {
    expect(at('Fine.')).toContain('Claude read the diff of 4 out of 5 changed files.');
  });
});
