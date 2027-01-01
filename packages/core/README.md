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

`change` fires once a burst of edits is over: 250 ms after the last one (`changeDelay`), or at once when the user presses something outside the editor, moves the focus out of it, or uses a shortcut with Ctrl, Cmd or Alt. So when a click handler of yours opens another document, the last edit has already been sent.

That order is not promised everywhere. Plain keys (J, Escape) and Alt with a symbol do not count, and a capturing listener on `window` that you added before the editor runs first. Where you have to be sure, save `editor.getDocument()` yourself before you show something else. As before, a document can have a text edit in it that is still open, and so an empty text box.

The container should have a size; the editor fills it. Useful options:

- `toolbar: false` hides the whole built-in UI; `ui: { zoom: false }` hides parts of it.
- `ui: { zoom: 'collapsed' }` starts the zoom bar tucked into the left edge as a small tab, for a phone or an app with a bar of its own at the bottom. A press on the tab opens it; a press outside it tucks it away again.
- `ui: { insets: { bottom: 56 } }` keeps the built-in UI and the watermark clear of a bar you draw over the canvas (see below).
- `fonts` adds fonts or replaces bundled ones: `[{ name: 'Caveat', url: '/fonts/caveat.woff2' }]`.
- `svgSanitizer` is required to import SVG files: without one, SVG imports are refused, never inserted unsanitized. `@devella/web` passes DOMPurify.
- `assets` is where imported pictures are kept ([pictures on your own server](../web/README.md#pictures-on-your-own-server)); without it they are gone when the page closes. `imageProcessor` hashes and re-encodes them (its `hash` must give the SHA-256 as 64 lower-case hex digits, or every picture is refused); `clipboard` connects Cut, Copy and Paste in the menu to the system clipboard.
- `preferences` is where the built-in UI keeps what it remembers (saved stickers, recent colours, the theme picked in the UI, the settings panel's pin): any `{ getItem, setItem }` object, `localStorage` by default. Editors given the same one share saved stickers.
- `fileSaver` saves the files the built-in UI makes; without it the browser downloads them (see below).

Every change goes through one command queue, so `undo()`, `redo()` and the `change` event cover edits made through the API too.

## Host bars and safe areas

If your app draws its own bar over an edge of the editor, tell the editor how much room it takes, in CSS px. The toolbar, the corner bars, the panels, menus and the watermark move in by it, and reading mode fits its page in the room that is left; the canvas still fills the editor, so notes show under a translucent bar. Exports do not change.

```js
const editor = createEditor(container, { ui: { insets: { bottom: 56 } } });

editor.setUiInsets({ bottom: 0 }); // the bar went away; edges left out are 0
```

The system's safe areas (`env(safe-area-inset-*)`: the home indicator on iPhone, Android's gesture bar) are added to the insets. They are 0 unless your page is drawn under the system's bars:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

Pass `safeArea: false` when your insets already count the safe area (a bar that reaches the bottom of the screen usually does), or when the editor sits in the middle of such a page and does not reach the screen's edges.

## Saving files yourself

The export dialog (PNG, JPG, PDF, or a ZIP of pages) and **Save as .devella file** in the context menu download their files. Pass `fileSaver` to put them somewhere else, or when your app runs in a web view that ignores downloads, as Obsidian does on Android:

```js
const editor = createEditor(container, {
  fileSaver: async (file) => {
    // Your app's own function. It writes "notes 1.png" when there is a "notes.png" already.
    await saveUnderFreeName(file.name, await file.arrayBuffer());
  },
});
```

It gets a `File` and may return a promise, which the UI waits for: the export dialog closes, and Save as .devella file says that the file is saved, once it resolves. When it rejects, the UI says that the file could not be saved, and the dialog stays open to try again. The error itself is not logged, and nobody is told once the editor is gone, so report it yourself where that matters.

Do not replace an older file: `file.name` repeats when a page is exported twice or two documents have the same title, and only a browser numbers its downloads by itself. Two saves can also be under way at the same time, with the same name.

`downloadFile(document, file)` is what the UI does without the option, for a host that saves only some files itself. `editor.export()` and `editor.exportArchive()` give you the file directly, so they do not call `fileSaver`.

## Pictures that could not be imported

The built-in UI says so in a short message, whether the picture came from the picker, a drop, a paste, Replace or the Library. With `toolbar: false` nothing shows, and the `imageproblem` event tells you instead, once per import that left files out:

```js
editor.on('imageproblem', ({ files }) => {
  for (const { name, problem } of files) console.log(name, problem); // notes.pdf format
});
```

| `problem` | Why |
| --- | --- |
| `format` | Not PNG, JPEG, WebP, GIF or SVG |
| `limit` | Past the 12 files one import takes |
| `unreadable` | The file could not be read |
| `svg-unusable` | Nothing to show was left of the SVG once it was sanitized |
| `no-sanitizer` | An SVG, and the editor has no `svgSanitizer` |
| `no-processor` | Nothing on this page can process pictures, or the `hash` of your `imageProcessor` does not give 64 lower-case hex digits; the file may be fine |
| `not-stored` | The asset store could not keep the file: it is full, or your server did not take it |

`insertImages` does not fire the event: its result has the same reasons in `failed`, and counts the files of the first two rows in `skipped`.

## Icon packs

The Library panel (Insert → Library) ships empty: icons come from packs you register, in the [IconifyJSON](https://iconify.design/docs/types/iconify-json.html) format every `@iconify-json/*` package uses. Nothing is downloaded.

```js
import lucide from '@iconify-json/lucide/icons.json';
import lucideInfo from '@iconify-json/lucide/info.json';
import logos from '@iconify-json/logos/icons.json';
import logosInfo from '@iconify-json/logos/info.json';

editor.registerIconPack({ ...lucide, info: lucideInfo });
editor.registerIconPack({ ...logos, info: logosInfo }, { kind: 'logos' }); // shown under the Logos tab
```

Pass both files: in these packages `icons.json` holds only the drawings, and the set's name, author and license are in `info.json`. Without `info` the pack is named after its prefix, the Library cannot show the license, and placed icons do not keep it. Some sets also give their version in `info.json`. For the others, Lucide and Logos among them, `asset.source.version` stays empty.

An inserted icon is sanitized with `svgSanitizer`, copied into the asset store with where it came from (`asset.source`: pack, icon, version, licence) and placed as a picture, so documents keep working when the pack is gone. Icons drawn in `currentColor` take the automatic ink: dark on paper, light on a dark canvas. `searchIcons(query)` and `insertIcon(pack, name, { at })` do the same from code; `registerIconSource` adds a source that searches elsewhere. A source that searches over the network (`online: host`) stays off in the Library until the user turns it on there, after being told where searches go. [`@devella/icons-iconify`](../icons-iconify/README.md) is one: it searches Iconify online, in the icon sets whose licence you allow.

### The user's own packs

Users can make packs from their own SVG files: in the Library they drop SVG files, a folder or a ZIP (or pick them), name the pack, and later rename or remove it. Each SVG is sanitized with `svgSanitizer` first; its file name becomes the icon's name, and one-colour icons follow the ink. A pack holds up to 2,000 icons of 256 KB each. `makeIconPack(files, { name })`, `renameIconPack` and `removeIconPack` do the same from code.

Made packs are kept in the `iconPacks` option, any object with `list`, `get`, `put` and `delete` (`IconPackStore`), and registered again when an editor mounts. Without one they last for the session; `@devella/web` keeps them in IndexedDB. A store whose packs can change while an editor is open (another editor, sync, a pack the host makes) also has `onChange(listener)`: it calls the listener with the pack's prefix, and open editors read that pack again.

### Icon licences

Devella reads the format of [Iconify](https://iconify.design), an open-source icon framework, but bundles no icons from it: the packs you register, and the icons your users place, come under each icon set's own licence. Most sets are MIT, Apache 2.0, ISC or CC BY 4.0, but some need attribution (CC BY), ask that adapted work keep the same licence (CC BY-SA), or allow no commercial use at all (CC BY-NC). Check the licence of every set before you ship it, especially in a commercial product.

The Library helps you keep track: it shows each icon's set and licence, and every placed icon keeps them in `asset.source`, so you can list which icons a document uses and credit the ones that need it.

## Heads of lines and arrows

Each end of a line or arrow has a head of its own: `none`, `arrow`, or a crow's foot for a data model: `one`, `many` or `one-or-many`. People choose them in the settings panel; your code uses `updateLines`:

```js
editor.updateLines({ startHead: 'one', endHead: 'many' }, [lineId]);
```

In the document they are the optional fields `startHead` and `endHead` of a line or arrow. Without them an arrow has an arrowhead at its end and a line has nothing, as before. A crow's foot stands on the edge of the block its end is attached to; for that the editor keeps the edge's direction in `startEdge` and `endEdge`, which your code need not set. An older editor opens such a document and keeps the fields, but does not draw a crow's foot.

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

The canvas and every export carry a small Devella watermark at the bottom-right. It cannot be turned off through options; `ui.insets` moves it in from its corner, never out of the editor.

## License

MIT. The bundled fonts are under the SIL Open Font License 1.1, each with its licence in `fonts/`; see `NOTICE`.
