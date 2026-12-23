// Prints the review that a Claude Code session wrote, as the comment for its pull request. Fails when
// the session holds no review. The Claude Code Review workflow runs it:
//
//   node scripts/check-claude-review.ts <session.jsonl> <owner/repo> <commit>
import { readFileSync } from 'node:fs';
import { readReview, reviewComment, type SessionMessage } from './claude-review.ts';

const [file, repo, commit] = process.argv.slice(2);
if (file === undefined || repo === undefined || commit === undefined) {
  throw new Error('usage: check-claude-review.ts <session.jsonl> <owner/repo> <commit>');
}

try {
  const lines = readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line !== '');
  const session = lines.map((line) => JSON.parse(line) as SessionMessage);
  process.stdout.write(reviewComment(readReview(session), repo, commit));
} catch (error) {
  // One line, for GitHub to show on the pull request's checks.
  const reason = String((error as Error).message)
    .replace(/\s+/g, ' ')
    .slice(0, 400);
  console.error(`::error title=No review took place::${reason}`);
  process.exit(1);
}
