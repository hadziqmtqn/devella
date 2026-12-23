// Prints the review that a Claude Code session wrote, as the comment for its pull request. Fails when
// the session holds no review. The Claude Code Review workflow runs it where the pull request is
// checked out as merged into its base:
//
//   node scripts/check-claude-review.ts <session.jsonl> <commit> <address of the files>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readReview, reviewComment, type SessionMessage } from './claude-review.ts';

const [file, commit, source] = process.argv.slice(2);
if (file === undefined || commit === undefined || source === undefined) {
  throw new Error('usage: check-claude-review.ts <session.jsonl> <commit> <address of the files>');
}
const names = execFileSync('git', ['diff', '--name-only', 'HEAD^1', 'HEAD'], { encoding: 'utf8' });

try {
  // Every message ends its line. What follows the last one was cut off.
  const lines = readFileSync(file, 'utf8').split('\n').slice(0, -1);
  const session = lines.map((line) => JSON.parse(line) as SessionMessage);
  const review = readReview(session, names.trim().split('\n'));
  console.error(`This review would cost $${review.cost.toFixed(2)} at API prices.`);
  process.stdout.write(reviewComment(review, commit, source));
} catch (error) {
  // One line, for GitHub to show on the pull request's checks.
  const reason = String((error as Error).message)
    .replace(/\s+/g, ' ')
    .slice(0, 400);
  console.error(`::error title=No review took place::${reason}`);
  process.exit(1);
}
