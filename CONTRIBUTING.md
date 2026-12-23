# Contributing to Devella

Thanks for helping. This guide covers setup, how work is tracked, and what a pull request needs before it can merge.

## Setup

You need Node.js 22.18 or newer and pnpm. The pnpm version is pinned in `package.json`; `corepack enable` picks it up.

```bash
git clone https://github.com/hadziqmtqn/devella.git
cd devella
pnpm install
pnpm exec playwright install   # once: Chromium, Firefox and WebKit for end-to-end tests
pnpm dev                       # playground at http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `pnpm dev` | Serves `apps/playground`, which mounts `<devella-canvas>` and reloads on change |
| `pnpm build` | Builds every package under `packages/` with tsdown |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:e2e` | End-to-end tests (Playwright) in Chromium, Firefox and WebKit |
| `pnpm typecheck` | TypeScript, every package |
| `pnpm lint` | Biome, then the check that every `t('key')` exists in `locales/en.json` |
| `pnpm format` | Applies Biome's fixes and formatting |

Workspace packages resolve to each other's `src` through the `@devella/source` export condition, so tests and the playground never need a build first.

## How work is tracked

- Every task is a [GitHub issue](https://github.com/hadziqmtqn/devella/issues), grouped by milestone (M0 to M6) and shown on the [project board](https://github.com/users/hadziqmtqn/projects/9). Issues labelled `good first issue` are a good place to start.
- Before you start, pick an issue from the board, comment on it so nobody else takes it, and work on one issue at a time.
- An issue's "Done when" checklist is its definition of done. If something in it can't be finished, open a follow-up issue instead of closing it with unchecked items.
- Work without an issue gets one first, so the board stays complete.

## Branches and pull requests

- Branch from `main`, named `m<milestone>/<issue>-<short-name>`, for example `m1/7-undo-history`.
- One issue per pull request. Put `Closes #<issue>` in the description so the issue and its card close on merge.
- Keep commits small and the description specific: what changed, why, and anything a reviewer should know. If you deliberately differ from the design spec or the reference prototype, say so and why.
- Write tests with the change: unit tests for the model, commands and migrations, and a Playwright spec for anything a user does with the mouse or keyboard.

## Required checks

Run these before opening a pull request:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
```

CI runs the same checks on every pull request, on Linux: typecheck, lint (`biome ci` and the translation-key check), unit tests, build and a dry-run publish (`pnpm check:pack`, then `npm publish --dry-run`) in one job, an install of the packed tarballs with pnpm, Yarn, Bun and Deno, and Playwright in Chromium, Firefox and WebKit. All of them must pass before merge. Pull requests that only change Markdown skip the test jobs.

`claude-review` is not one of them. Claude reads the pull request and leaves what it found in one comment, which the next review replaces. Its green check only means that the review took place, so read the comment before merging. Without a review, at the usage limit for example, it fails and says why. Drafts and pull requests from forks are not reviewed, and show the check as skipped.

## Preview deploys

The playground is deployed to Vercel for testing on real devices (an iPad, other laptops). `vercel.json` installs with the pnpm pinned in `packageManager` (through Corepack), builds only `apps/playground`, and serves `apps/playground/dist`; the playground compiles the workspace packages from `src`, so nothing else is built first. Each pull request gets its own preview URL, posted by Vercel on the pull request, and every merge to `main` updates the production URL. Tags don't deploy. A push that changes nothing under `apps/` or `packages/` (other than `*.test.ts`), the root `package.json`, the lockfile, `pnpm-workspace.yaml`, `tsconfig.base.json` or `vercel.json` is skipped by `ignoreCommand`; it compares with the branch's last deployed commit (`VERCEL_GIT_PREVIOUS_SHA`). A branch's first deploy always builds, and so does any push git can't compare. These URLs are public unless the project's Deployment Protection is on. The production URL, [play.devella.bekenweb.com](https://play.devella.bekenweb.com), is the public demo linked from the READMEs; pull request previews are for testing. The website and documentation at [devella.bekenweb.com](https://devella.bekenweb.com) are built from their own repository, [hadziqmtqn/devella-site](https://github.com/hadziqmtqn/devella-site). To try the same build locally:

```bash
pnpm --filter @devella/playground build
pnpm --filter @devella/playground exec vite preview
```

## Releasing

`@devella/core`, `@devella/web`, `@devella/react` and `@devella/icons-iconify` are published to npm together, at one version, from `main`. pnpm, Yarn, Bun and Deno install from the same registry, so npm is the only place they are published. No npm token is stored anywhere: the Release workflow signs in to npm through trusted publishing (GitHub's OIDC token).

### Versions and dist-tags

A version is either stable, `X.Y.Z`, or a pre-release, `X.Y.Z-beta.N` or `X.Y.Z-rc.N`; `pnpm check:pack` refuses any other form. A new minor version starts as betas, then a release candidate once nothing big is expected to change, then the stable version: `0.1.0-beta.0`, `0.1.0-beta.1`, …, `0.1.0-rc.0`, `0.1.0`. Stable versions go to the npm dist-tag `latest`, so `npm install @devella/web` gets the last stable version; a pre-release goes to the dist-tag named after it (`beta`, `rc`), installed with `npm install @devella/web@beta`, and the Release workflow marks its GitHub Release as a pre-release.

### A release

1. In a pull request, set the same `version` in the `package.json` of `packages/core`, `packages/web`, `packages/react` and `packages/icons-iconify`. CI packs all four and runs a dry-run publish with the dist-tag the version gets. For a release whose generated notes would not read well (the first beta, the first stable version), add hand-written notes as `.github/release-notes/vX.Y.Z.md` (the tag's name, `-beta.N` included).
2. After it is merged, rehearse if you like: Actions → Release → Run workflow runs every step except the publish.
3. On GitHub, Releases → Draft a new release. Choose a new tag named after the version (`v0.1.0-beta.1`, the `v` and any `-beta.N` included) with `main` as the target, give it a title, and write notes or leave them empty. Then **Publish release**. Publishing it starts the Release workflow, which checks that the tag's commit is on `main` and that the tag matches the version, runs the checks, packs, and publishes core, then web, then react, then icons-iconify, with provenance, to the version's dist-tag. Then it completes the GitHub Release: the four tarballs are attached, empty notes are filled from `.github/release-notes/<tag>.md` if it exists and otherwise generated from the merged pull requests, grouped by label in `.github/release.yml`, and the pre-release flag is set from the version (whether or not the box was ticked). Pushing a tag on its own publishes nothing, and a draft publishes nothing until it is published.
4. If the run fails, the GitHub Release goes back to a draft. Fix the cause and publish the draft again (or re-run the failed job). A version already on npm is skipped, so a release that failed half-way is finished this way. The workflow runs from the tag's commit: when the fix is a commit, delete the tag on GitHub and make the new commit of `main` the draft's target, so publishing the draft tags that one. Before publishing, check that the draft still names the tag `vX.Y.Z`: once the tag is gone, GitHub can rename it to `untagged-…`. The GitLab mirror never overwrites a tag, so delete it there too.

The trusted publishers are set once per package and don't need to change for a new version or a new release: they name the repository, the workflow file `release.yml` and the environment `npm`, not the event that starts the workflow. Only a new package, or renaming the workflow file or the environment, needs them set again (see below).

`pnpm check:pack` (after `pnpm build`) packs the packages and checks the tarballs: no `workspace:` ranges or `@devella/source` condition left in the manifest, every export target and bundled font present, `README.md`, `LICENSE` and `NOTICE` included, one version for all of them and its dist-tag; then it installs the tarballs into an empty project with npm, imports them in Node and renders `<DevellaCanvas>` on the server. CI repeats that install with pnpm, Yarn (Plug'n'Play), Bun and Deno: `node scripts/smoke-install.ts --dir <tarball folder> --pm <npm|pnpm|yarn|bun|deno>`. Deno installs through npm there, because a local tarball has no `npm:` specifier before the publish. Published `exports` come from each package's `publishConfig`, which `pnpm pack` applies.

### npm setup and the first release

A trusted publisher can only be added to a package that already exists on npm, so the very first version (`0.1.0-beta.0`) is published by hand, from a maintainer's machine, and has no provenance. Every later version comes from the Release workflow.

1. Create the npm organization `devella` (it owns the `@devella` scope), with two-factor authentication on the maintainer's account.
2. On the commit of `main` that carries the first version, build and pack, then publish the three tarballs in order. npm asks for two-factor authentication in the browser. `--provenance=false` is needed because provenance can only be made in CI, and `--tag` because npm refuses a pre-release without one:

   ```bash
   pnpm install --frozen-lockfile && pnpm build && pnpm check:pack --out /tmp/devella-pack
   npm login
   for p in core web react; do npm publish "/tmp/devella-pack/devella-$p-0.1.0-beta.0.tgz" --access public --provenance=false --tag beta; done
   ```

3. Add a trusted publisher to each of the three packages, either on npmjs.com (Settings → Trusted Publisher → GitHub Actions: repository `hadziqmtqn/devella`, workflow `release.yml`, environment `npm`, direct publish allowed) or from the terminal, where npm asks for two-factor authentication in the browser each time. `npm trust list @devella/core` shows what is set.

   ```bash
   for p in core web react; do npm trust github "@devella/$p" --file release.yml --repo hadziqmtqn/devella --env npm --allow-publish --yes; done
   ```

   This needs the maintainer's own npm login: the workflow's OIDC token may publish but not change trusted publishers, so it cannot be automated without storing an npm token, which this project does not do.
4. Publish the GitHub Release for `v0.1.0-beta.0` as in step 3 of "A release". The Release workflow finds the three versions already on npm, skips the publish, and completes the GitHub Release.

### A new package

A package added under `packages/` (such as `@devella/icons-iconify`) is released with the others, at their version, but npm only takes a trusted publisher for a package that exists. So its first version is published by hand, at the version of the release that first carries it (never an earlier one: it may need what that release adds to core):

1. On the release commit, before publishing the GitHub Release, build and pack as in step 2 above and publish only the new package's tarball by hand (`--provenance=false`, with `--tag` for a pre-release). npm takes a few minutes to process a new package: wait until `npm view <package> version` shows it before step 3, because the workflow skips only what it can see on npm.
2. Add its trusted publisher (step 3 above).
3. Publish the GitHub Release. The Release workflow publishes the other packages and skips the new one, already on npm. Every later version comes from the workflow.

Until then the Release workflow cannot publish it and the release goes back to a draft. A new package is also added to `RELEASED` in `scripts/check-pack.ts` and to the tarball loops in `release.yml`.

## Rules the code must keep

These come from the design and are checked in review. [CLAUDE.md](CLAUDE.md) has the full list.

- `@devella/core` depends only on `perfect-freehand` and `rbush`, and must run without a DOM for everything except mounting the editor. Lint stops core importing an adapter, and `@devella/web` importing `@devella/react`; the React package wraps `@devella/web`, so it may import it.
- Every document change goes through the command queue. Nothing mutates the document outside a command.
- The built-in UI only calls the public editor API.
- All UI text goes through `t('key')` with an entry in `packages/core/locales/en.json`. Use placeholders (`{count} elements selected`), never string concatenation.
- Schema changes bump `schemaVersion` and ship a migration with tests.
- Performance budgets are part of done: pan and zoom stay smooth with 2,000 elements, and a 500-point stroke draws without visible lag.

## License

Devella is licensed under the [MIT License](LICENSE). [NOTICE](NOTICE) lists third-party components. By contributing, you agree that your contribution is licensed the same way. Do not edit `LICENSE` or `NOTICE`, and do not remove or restyle the watermark.

Each published package declares `"license": "MIT"` and ships `LICENSE` and `NOTICE`, which its `prepack` script copies from the repository root.
