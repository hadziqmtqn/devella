// What a Claude Code session did with a pull request, read from its messages (`claude -p` with
// `--output-format stream-json --verbose`): the review it wrote, or why there is none. That the
// session ended well is no proof: it does so too when nobody looked at the change (#289).

interface Block {
  type: string;
  content?: string | { text?: string }[];
}

/** The parts of a session's messages that are read here. */
export interface SessionMessage {
  type: string;
  message?: { content?: string | Block[] };
  // A task that ended.
  subtype?: string;
  summary?: string;
  status?: string;
  // The end of the session.
  is_error?: boolean;
  result?: string;
  total_cost_usd?: number;
  subagent_stats?: {
    spawned: number;
    completed: number;
    failed: number;
    killed?: { parent: number };
  };
}

export interface Review {
  text: string;
  /** How many files the pull request changes, and how many of them Claude saw the diff of. */
  files: number;
  seen: number;
  /** What the session would cost at API prices, in US dollars. */
  cost: number;
}

// The line that opens a file's part of a diff, whichever way Claude got the diff.
const FILE_IN_DIFF = /\bdiff --git .* "?b\/(.+?)"?$/gm;

// How /code-review starts its answer when it reviewed something else.
const UNREAD = 'Could not read GitHub pull request';

/**
 * The review in a session about a pull request that changes `files`, the names as git prints them.
 * Throws, saying why, when the session holds none.
 */
export function readReview(session: readonly SessionMessage[], files: readonly string[]): Review {
  const result = session.findLast(({ type }) => type === 'result');
  const text = result?.result?.trim();
  if (!result || result.is_error || !text || !session.some(finishesReview)) {
    throw new Error(`Claude Code did not finish the review: ${text || 'it gave no answer.'}`);
  }

  const { spawned = 0, completed = 0, failed = 0, killed } = result.subagent_stats ?? {};
  // An agent that Claude stopped itself is done too.
  const atWork = spawned - completed - failed - (killed?.parent ?? 0);
  if (atWork > 0) throw new Error(`Claude ended with ${atWork} of its agents at work: ${text}`);

  const shown = new Set(
    session
      .flatMap(toolOutputs)
      .flatMap((output) => [...output.matchAll(FILE_IN_DIFF)].map((line) => line[1])),
  );
  // Git puts quotes around names that are not plain ASCII.
  const seen = files.filter((file) => shown.has(file.replaceAll('"', ''))).length;
  if (seen === 0 || text.startsWith(UNREAD)) {
    throw new Error(`Claude did not read the diff of the pull request: ${text}`);
  }
  return { text, files: files.length, seen, cost: result.total_cost_usd ?? 0 };
}

// /code-review is a task within the session. When it fails, at the usage limit for example, the
// session still ends well, with the error as its answer.
function finishesReview({ subtype, summary, status }: SessionMessage): boolean {
  return subtype === 'task_notification' && summary === '/code-review' && status === 'completed';
}

// What the tools that Claude used gave it to read.
function toolOutputs({ message }: SessionMessage): string[] {
  const blocks = Array.isArray(message?.content) ? message.content : [];
  return blocks
    .filter((block) => block.type === 'tool_result')
    .flatMap(({ content = '' }) =>
      typeof content === 'string' ? content : content.map(({ text = '' }) => text),
    );
}

/**
 * The review as a comment on the pull request whose last commit is `commit`. Places in the code
 * link to the files under the address `source`, the ones that Claude read.
 */
export function reviewComment(review: Review, commit: string, source: string): string {
  // `path/to/file.ts:12` becomes a link to that line. A bare `file.ts:12` can be in any folder.
  const text = review.text.replace(
    /`((?:[\w@.-]+\/)+[\w@.-]+):(\d+)`/g,
    (place, path, line) => `[${place}](${source}/${path}#L${line})`,
  );
  return `**Claude's review** of ${commit}

${text}

<sub>Claude read the diff of ${review.seen} out of ${review.files} changed files. A green check means that this review took place, not that it found nothing.</sub>
`;
}
