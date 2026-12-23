import { describe, expect, test } from 'vitest';
import { readReview, reviewComment, type SessionMessage } from './claude-review.ts';

const call = (id: string, command: string): SessionMessage => ({
  type: 'assistant',
  message: { content: [{ type: 'tool_use', id, input: { command } }] },
});
const answer = (id: string, is_error = false): SessionMessage => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, is_error }] },
});
const result = (text: string, more: Partial<SessionMessage> = {}): SessionMessage => ({
  type: 'result',
  subtype: 'success',
  is_error: false,
  result: text,
  ...more,
});
const diff = [call('1', 'gh pr diff 283'), answer('1')];

describe('readReview', () => {
  test('reads the review and counts what Claude ran besides the diff', () => {
    const session = [
      { type: 'system' },
      { type: 'user', message: { content: 'Review target: `283`' } },
      ...diff,
      call('2', 'cat packages/core/src/ui/zoom/collapse.ts'),
      answer('2'),
      call('3', 'cat nowhere.ts'),
      answer('3', true),
      result('No bugs found.\n'),
    ];
    expect(readReview(session)).toEqual({ text: 'No bugs found.', commands: 1 });
  });

  // What the check used to pass: the agents that review were still at work (#289).
  test('refuses a session that ended before its agents did', () => {
    const agents = { spawned: 2, completed: 1, failed: 0 };
    const session = [...diff, result('I will wait for them.', { subagent_stats: agents })];
    expect(() => readReview(session)).toThrow('1 of its agents still at work');
  });

  test('takes the last result, the one after the agents came back', () => {
    const early = result('I will wait.', {
      subagent_stats: { spawned: 2, completed: 0, failed: 0 },
    });
    const late = result('One bug.', { subagent_stats: { spawned: 2, completed: 1, failed: 1 } });
    expect(readReview([...diff, early, late]).text).toBe('One bug.');
  });

  test('refuses a session that did not read the diff', () => {
    const unread = 'did not read the diff';
    expect(() => readReview([result('No issues found.')])).toThrow(unread);
    const refused = [call('1', 'gh pr diff 283'), answer('1', true), result('No issues found.')];
    expect(() => readReview(refused)).toThrow(unread);
    const other = result('Could not read GitHub pull request 283: so this is of the code here.');
    expect(() => readReview([...diff, other])).toThrow(unread);
  });

  test('says why Claude Code stopped', () => {
    const limit = result("You've hit your limit", { is_error: true });
    expect(() => readReview([limit])).toThrow("an error: You've hit your limit");
    const crash = { type: 'result', subtype: 'error_during_execution' };
    expect(() => readReview([...diff, crash])).toThrow('an error: error_during_execution');
    expect(() => readReview(diff)).toThrow('without a result');
    expect(() => readReview([])).toThrow('without a result');
    expect(() => readReview([...diff, result(' ')])).toThrow('wrote nothing');
  });
});

describe('reviewComment', () => {
  const at = (text: string, commands = 3) =>
    reviewComment({ text, commands }, 'hadziqmtqn/devella', '32a386ad');

  test('names the commit and links the places in the code', () => {
    const comment = at('1. `packages/core/src/ui/zoom/collapse.ts:46`: the popover stays open.');
    expect(comment).toContain("**Claude's review** of 32a386ad\n");
    expect(comment).toContain(
      '1. [`packages/core/src/ui/zoom/collapse.ts:46`](https://github.com/hadziqmtqn/devella/blob/32a386ad/packages/core/src/ui/zoom/collapse.ts#L46): the popover',
    );
  });

  test('leaves other code alone', () => {
    expect(at('`color-scheme:only` and `a.ts`')).toContain('\n`color-scheme:only` and `a.ts`\n');
  });

  test('says how far Claude looked', () => {
    expect(at('Fine.')).toContain('Claude read the diff and ran 3 more commands.');
    expect(at('Fine.', 0)).toContain('Claude read the diff and nothing else.');
  });
});
