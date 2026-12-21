# Devella

An aesthetic notes canvas for the web and Obsidian: typed handwriting fonts, sticky notes, washi tape, notebook pages and an optional pen, on an infinite canvas in the spirit of Excalidraw.

**[Try the demo](https://play.devella.bekenweb.com)** · **[Documentation](https://devella.bekenweb.com/docs)**

> **Status:** 0.1, the first release. Expect changes before 1.0. Follow progress on the [project board](https://github.com/hadziqmtqn/devella/projects) and the [milestones](https://github.com/hadziqmtqn/devella/milestones).

## Install

```bash
npm install @devella/web
```

Or with another package manager: `pnpm add @devella/web`, `yarn add @devella/web`, `bun add @devella/web`, or in Deno `deno add npm:@devella/web`. All of them install from the npm registry.

```html
<devella-canvas autosave="my-notes" style="display: block; height: 100vh"></devella-canvas>

<script type="module">
  import '@devella/web';
</script>
```

Without a build step, import it from a CDN instead; [esm.sh](https://esm.sh) resolves its dependencies:

```html
<script type="module">
  import 'https://esm.sh/@devella/web@0.1';
</script>
```

The [`@devella/web` README](packages/web/README.md#from-a-cdn) also shows jsDelivr with an import map.

The element keeps the document in IndexedDB under the `autosave` key. To save it yourself, set `document` and listen for `devella-change`; see the [`@devella/web` README](packages/web/README.md). To mount the editor without the custom element, or to read and migrate documents in Node, use [`@devella/core`](packages/core/README.md).

## Packages

| Package | What it is |
| --- | --- |
| `@devella/core` | The editor: document model, commands, rendering, input, export and the built-in UI. Framework-free. |
| `@devella/web` | The `<devella-canvas>` custom element, plus the browser pieces core leaves out (SVG sanitizer, asset storage). |
| `@devella/react` | `<DevellaCanvas>`, a thin React wrapper around `@devella/web` ([README](packages/react/README.md)). |
| `@devella/icons-iconify` | Searches Iconify online from the Library, limited to the icon set licences you allow; off until the user turns it on ([README](packages/icons-iconify/README.md)). |
| `devella-obsidian` | The Obsidian plugin, released on GitHub (after the MVP). |

## Roadmap

The MVP is built in milestones M0 to M5; M6 adds React, Obsidian and asset integrations.

| Milestone | Scope |
| --- | --- |
| M0 Repo | Monorepo, build, tests in Chromium, Firefox and WebKit, CI |
| M1 Canvas | Document model, commands and undo, SVG rendering, pages, selection, autosave |
| M2 Blocks | Text, sticky notes, shapes, attached lines, to-do lists, tables, context menu |
| M3 Writing | Rich text, toolbar, quick-settings bubble, panel, Pages and outline, find |
| M4 Ink | Pen, highlighter, eraser, lasso and group transform, PNG/JPG/PDF export |
| M5 Notebook | Paper templates, covers, reading mode, washi tape, stickers, images — MVP release |
| M6 Integrations | React wrapper, Obsidian plugin, vault and S3/R2 assets, icon packs |

## Browser support

Support is defined per engine; browsers built on the same engine are supported when their engine version meets the minimum.

- **Blink** (Chrome, Edge, Brave, Opera, Vivaldi, Arc): last 2 versions
- **Gecko** (Firefox, Zen, LibreWolf): last 2 versions
- **WebKit** (Safari, Orion, every browser on iPhone and iPad): Safari and iPadOS 16.4+

## Development

Requires Node.js 22+ and pnpm (the version is pinned in `package.json`; `corepack enable` picks it up).

```bash
pnpm install
pnpm exec playwright install   # once, downloads Chromium, Firefox and WebKit
pnpm dev                       # playground at http://localhost:5173
pnpm build                     # all packages
pnpm test                      # unit tests (Vitest)
pnpm test:e2e                  # end-to-end tests (Playwright) in all three engines
pnpm typecheck
pnpm lint                      # Biome; `pnpm format` applies fixes
```

Workspace packages resolve to their `src` through the `@devella/source` export condition, so tests and the playground never need a build first.

## Contributing

Tasks live in [GitHub Issues](https://github.com/hadziqmtqn/devella/issues), grouped by milestone. Issues labelled `good first issue` are a good place to start. Read the [contributing guide](CONTRIBUTING.md) for setup, branch names and the checks a pull request needs.

## License

[MIT](LICENSE). Third-party notices are in [NOTICE](NOTICE).

The bundled handwriting fonts (Patrick Hand, Caveat, Gochi Hand, Kalam, Playpen Sans and Pacifico) are under the SIL Open Font License 1.1, each with its licence in [`packages/core/fonts`](packages/core/fonts).

Icon packs for the Library use the [Iconify](https://iconify.design) format. Devella bundles none of them: each icon set has its own licence, and some allow no commercial use. See [Icon licences](packages/core/README.md#icon-licences) before you ship a pack.
