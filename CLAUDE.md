# CLAUDE.md

Guidance for Claude Code (and human contributors) working in this repository.

## What Devella is

An aesthetic notes canvas: typed handwriting fonts first, freehand pen optional. Excalidraw-like infinite canvas with notebook pages (Goodnotes is the reference for the notebook feel). Ships as a framework-free core, a web component, a React wrapper and an Obsidian plugin. License: MIT (see `LICENSE`; third-party notices in `NOTICE`).

## Specification and tasks

- The **design spec, implementation plan and reference prototype** are in the private repository `hadziqmtqn/devella-notes` (`spec/`, `prototype/`), for maintainers; clone it next to this one. Its README says how to set up a new machine. Without access, work from the issue and this file, and ask in the issue when the intended behaviour is unclear.
- **Tasks** are GitHub Issues, grouped by milestone (M0–M6) and labelled by area. Work one issue at a time; reference it in the branch name and the PR (`m1/123-undo-history`, "Closes #123").
- The [project board](https://github.com/users/hadziqmtqn/projects/9) shows what is next, across all Devella repositories. Look at In Progress first, then at Todo in the earliest open milestone. Work without an issue gets one first, and its card moves to In Progress when you start.
- An issue's checklist is its definition of done. Do not close an issue with unchecked items; open a follow-up issue instead.
- The **reference prototype** shows the intended behaviour. When the spec and the prototype disagree, the spec wins; when you deliberately differ from either, say so in the PR.

## Repository layout

```
packages/core            @devella/core            model, commands, render (SVG), input, export, built-in UI
packages/web             @devella/web             <devella-canvas> custom element, SVG sanitizer, asset stores
packages/react           @devella/react           thin wrapper around @devella/web
packages/icons-iconify   @devella/icons-iconify   Iconify search for the Library, limited to allowed licenses
apps/playground          dev page that mounts <devella-canvas>
```

Two more repositories install `@devella/*` from npm, so a change here reaches them only after a release (see "Releasing" in [CONTRIBUTING.md](CONTRIBUTING.md)):

- [devella-obsidian](https://github.com/hadziqmtqn/devella-obsidian): the Obsidian plugin.
- [devella-site](https://github.com/hadziqmtqn/devella-site): landing page and documentation.

pnpm workspaces only (no Turborepo). Build with tsdown, unit tests with Vitest, end-to-end tests with Playwright.

## Commands

```
pnpm install
pnpm build          # all packages
pnpm dev            # playground
pnpm test           # Vitest
pnpm test:e2e       # Playwright: Chromium, Firefox, WebKit
pnpm typecheck
pnpm lint
```

Run `pnpm typecheck`, `pnpm lint`, `pnpm test` and the relevant `pnpm test:e2e` specs before saying a task is done.

## Architecture rules (do not break these)

1. **`@devella/core` depends only on `perfect-freehand` and `rbush`.** No framework, no DOM library, no i18n library, no other runtime dependency. Ask before adding one anywhere else.
2. **Core runs without a DOM** for everything except mounting the editor: model, commands, layout and export rendering must work in Node and in a Web Worker. Browser-only pieces (sanitizer, IndexedDB, clipboard) are injected by the host or live in `@devella/web`.
3. **SVG imports are sanitized by a sanitizer the host passes in.** `@devella/web` passes DOMPurify. If no sanitizer is given, core refuses SVG imports; it never skips sanitizing. SVG is shown as an image, never inserted into the DOM.
4. **Every document change goes through one command queue.** Undo/redo, autosave and async work (image hashing, IndexedDB) must not interleave. Never mutate the document outside a command.
5. **The built-in UI only calls the public editor API.** The UI can be turned off (`toolbar: false`) or hidden part by part (`ui: { … }`), and may later move to its own package.
6. **Schema changes bump `schemaVersion` and ship a migration with tests.** The current version is 2 (lines store `startBinding` / `endBinding` as `{ elementId, row? }`; `row` is optional, so it needs no new version; the same goes for `startHead` / `endHead`, the heads at a line's ends).
7. **All UI text goes through `t('key')`** from `locales/en.json`. Use placeholders (`{count} elements selected`), never string concatenation; plurals via `Intl.PluralRules`, numbers and dates via `Intl`. CI fails on keys used in code but missing from `en.json`. English only for the MVP.
8. **The Devella watermark** is rendered on the canvas and in every export, bottom-right, and cannot be disabled through options.

## Product decisions already made

- Default font: Patrick Hand. Bundled fonts (OFL): Patrick Hand, Caveat, Gochi Hand, Kalam, Playpen Sans, Pacifico. Fonts are bundled, never loaded from the internet.
- Toolbar has 9 buttons: Select, Lasso, Hand │ Text, Note, Pen▾ (pen, eraser), Highlighter │ Shape▾ │ Insert+ (to-do, table, image, stickers, washi tape). Hand (#226, not in the prototype) pans with one finger or the mouse and has no single-key shortcut (H is the highlighter). Keyboard shortcuts stay as listed in the spec.
- Selecting a block shows a quick-settings bubble next to it; the full settings panel opens from ⋯ or Ctrl/Cmd + \ and can be pinned. Drawing tools show a strip under the toolbar with one-tap colours.
- Deleting a block also deletes lines attached to it.
- Lines and arrows can carry a label at the halfway point of their path. A line end dropped on a table row attaches to that row (ERD-style), and row-to-row lines default to the S-curve.
- Obsidian files use `.devella.md` (Markdown with frontmatter, searchable text, a JSON block). `.devella` is the portable ZIP export (`doc.json` + `assets/`).
- Images: processed in a Web Worker, longest side 2,560 px, re-encoded to WebP (drops EXIF), stored by SHA-256 id. Files never live inside the document JSON.

## Browser support

Per engine: Blink and Gecko last 2 versions, WebKit Safari / iPadOS 16.4+. CI runs Playwright on Chromium, Firefox and WebKit (Linux runners). Forks (Brave, Zen, Orion…) are supported when their engine meets the minimum; fork-only bugs are investigated but not covered by CI.

## Working style

- Keep PRs to one issue. Prefer small, reviewable commits.
- **One responsibility per module; never pile logic into one file.** Each feature lives in its own folder (`src/shapes/`, `src/table/`, …), split into files by job: commands, layout and rendering, the tool and its gestures, editing. `editor.ts` only creates the parts and wires them together; gestures, commands, layout and option handling belong to the feature's module. When a file starts mixing concerns, or grows past roughly 400 lines, split it in the same PR instead of adding to it. Shared helpers live in the module that owns the concept (geometry in `model/geometry.ts`, one colour module), not copied into each feature.
- Write tests with the change: unit tests for model, commands and migrations; a Playwright spec for anything a user does with the mouse or keyboard.
- Performance budgets are part of done: pan and zoom stay smooth with 2,000 elements; a 500-point stroke draws without visible lag.
- UI strings in US English, wording follows the prototype. Code comments in English.
- Do not edit `LICENSE` or `NOTICE` without the maintainer's decision, and do not remove or restyle the watermark.
