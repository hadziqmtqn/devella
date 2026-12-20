# @devella/core

The [Devella](https://github.com/hadziqmtqn/devella) editor without a framework: document model, commands and undo, SVG rendering, input, export and the built-in UI. Typed handwriting fonts first, freehand pen optional, on an infinite canvas with notebook pages.

[Try the demo](https://play.devella.bekenweb.com) · [Documentation](https://devella.bekenweb.com/docs)

Most pages want [`@devella/web`](https://www.npmjs.com/package/@devella/web) instead: the `<devella-canvas>` element, with IndexedDB autosave, image storage, the clipboard and an SVG sanitizer already wired in. Use core directly to mount the editor yourself or to work with documents outside a browser.

## Install

```bash
npm install @devella/core
```

pnpm, Yarn and Bun work the same way (`pnpm add`, `yarn add`, `bun add`); in Deno, `deno add npm:@devella/core`.

The bundled handwriting fonts (Patrick Hand, Caveat, Gochi Hand, Kalam, Playpen Sans, Pacifico) load from the package itself, never from the internet, so your bundler must serve the files referenced with `new URL(…, import.meta.url)` (Vite, webpack 5, Rollup and esbuild do this).

## Mount the editor

```js
import { createEditor } from '@devella/core';

const editor = createEditor(document.querySelector('#notes'), {
  document: savedDocument, // optional: any schema version this build reads
  theme: 'system',
});

const stop = editor.on('change', ({ document }) => save(JSON.stringify(document)));

// Later
stop();
editor.destroy();
```

The container should have a size; the editor fills it. Useful options:

- `toolbar: false` hides the whole built-in UI; `ui: { zoom: false }` hides parts of it.
- `fonts` adds fonts or replaces bundled ones: `[{ name: 'Caveat', url: '/fonts/caveat.woff2' }]`.
- `svgSanitizer` is required to import SVG files: without one, SVG imports are refused, never inserted unsanitized. `@devella/web` passes DOMPurify.
- `assets` and `imageProcessor` store and re-encode imported pictures; `clipboard` connects Cut, Copy and Paste in the menu to the system clipboard.
- `preferences` is where the built-in UI keeps what it remembers (saved stickers, recent colours, the theme picked in the UI, the settings panel's pin): any `{ getItem, setItem }` object, `localStorage` by default. Editors given the same one share saved stickers.

Every change goes through one command queue, so `undo()`, `redo()` and the `change` event cover edits made through the API too.

## Without a DOM

The document model, commands, layout and export rendering run in Node and in Web Workers:

```js
import { loadDocument, SCHEMA_VERSION } from '@devella/core';

const doc = loadDocument(JSON.parse(text)); // validates, and migrates older schema versions
console.log(doc.schemaVersion === SCHEMA_VERSION); // true
```

`loadDocument` throws a `DocumentError` listing what is wrong instead of returning a document that would render half.

`shortcutGroups(t, mac)` returns the list the Keyboard shortcuts dialog shows, grouped and labelled, with keys written for a Mac (`⌘ + Z`) or other platforms (`Ctrl + Z`). Use it to generate documentation that stays in step with the editor:

```js
import { createTranslator, shortcutGroups } from '@devella/core';

for (const group of shortcutGroups(createTranslator(), false)) {
  console.log(group.title, group.rows.map((row) => `${row.keys}: ${row.label}`));
}
```

## Watermark

The canvas and every export carry a small Devella watermark at the bottom-right. It cannot be turned off through options.

## License

MIT. The bundled fonts are under the SIL Open Font License 1.1, each with its licence in `fonts/`; see `NOTICE`.
