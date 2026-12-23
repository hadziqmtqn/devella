// What a Claude Code session did with a pull request, read from its messages (`claude -p` with
// `--output-format stream-json --verbose`): the review it wrote, or why there is none. That the
// session ended well is no proof: it does so too when nobody looked at the change (#289).

interface Block {
  type: string;
  id?: string;
  input?: { command?: string };
  tool_use_id?: string;
  is_error?: boolean;
}

/** The parts of a session's messages that are read here. */
export interface SessionMessage {
  type: string;
  subtype?: string;
  message?: { content?: string | Block[] };
  is_error?: boolean;
  result?: string;
  subagent_stats?: { spawned: number; completed: number; failed: number };
}

export interface Review {
  text: string;
  /** Commands Claude ran besides the one that shows the diff. */
  commands: number;
}

// How /code-review reads a pull request, and what its answer starts with when it could not.
const DIFF = /\bgh pr diff\b|application\/vnd\.github\.(v3\.)?diff/;
const UNREAD = 'Could not read GitHub pull request';

/** The review in a session. Throws, saying why, when the session holds none. */
export function readReview(session: readonly SessionMessage[]): Review {
  const result = session.findLast((message) => message.type === 'result');
  const text = result?.result?.trim() ?? '';
  if (result === undefined) throw new Error('Claude Code ended without a result.');
  if (result.is_error || result.subtype !== 'success') {
    throw new Error(`Claude Code stopped with an error: ${text || result.subtype}`);
  }

  const agents = result.subagent_stats;
  const unfinished = agents ? agents.spawned - agents.completed - agents.failed : 0;
  if (unfinished > 0) {
    throw new Error(`Claude ended with ${unfinished} of its agents still at work: ${text}`);
  }

  const blocks = session.flatMap(({ message }) =>
    Array.isArray(message?.content) ? message.content : [],
  );
  const failed = new Set(blocks.filter((b) => b.is_error).map((b) => b.tool_use_id));
  const calls = blocks.filter((b) => b.type === 'tool_use' && !failed.has(b.id));
  const diffs = calls.filter((call) => DIFF.test(call.input?.command ?? ''));
  if (diffs.length === 0 || text.startsWith(UNREAD)) {
    throw new Error(`Claude did not read the diff of the pull request: ${text}`);
  }
  if (text === '') throw new Error('Claude read the pull request and wrote nothing about it.');
  return { text, commands: calls.length - diffs.length };
}

/** The review as a comment on the pull request in `repo` whose last commit is `commit`. */
export function reviewComment(review: Review, repo: string, commit: string): string {
  // `path/to/file.ts:12` becomes a link to that line.
  const text = review.text.replace(
    /`([\w@./-]+\.\w+):(\d+)`/g,
    (place, path, line) => `[${place}](https://github.com/${repo}/blob/${commit}/${path}#L${line})`,
  );
  const looked =
    review.commands === 0
      ? 'Claude read the diff and nothing else.'
      : `Claude read the diff and ran ${review.commands} more commands.`;
  return `**Claude's review** of ${commit}

${text}

<sub>${looked} A green check means that this review took place, not that it found nothing.</sub>
`;
}
