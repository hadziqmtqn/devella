# @devella/web

`<devella-canvas>`: the [Devella](https://github.com/hadziqmtqn/devella) notes canvas as a custom element. Typed handwriting fonts, sticky notes, washi tape, notebook pages and an optional pen, on an infinite canvas.

[Try the demo](https://play.devella.bekenweb.com) · [Documentation](https://devella.bekenweb.com/docs)

## Install

```bash
npm install @devella/web
```

pnpm, Yarn and Bun work the same way (`pnpm add`, `yarn add`, `bun add`); in Deno, `deno add npm:@devella/web`.

`@devella/core` comes with it. The bundled handwriting fonts load from the package itself, never from the internet, so your bundler must serve the files referenced with `new URL(…, import.meta.url)` (Vite, webpack 5, Rollup and esbuild do this).

### From a CDN

Without a bundler, import the package from a CDN. The fonts then load from the same CDN, next to the package, so the page depends on that host; bundle the package when it must not. `@0.1` follows the 0.1 patch releases; pin the exact version you tested (`@0.1.0`) once the page matters.

With [esm.sh](https://esm.sh), which resolves the dependencies:

```html
<script type="module">
  import 'https://esm.sh/@devella/web@0.1';
</script>
```

With [jsDelivr](https://www.jsdelivr.com) and an import map, which serves the published files as they are:

```html
<script type="importmap">
  {
    "imports": {
      "@devella/web": "https://cdn.jsdelivr.net/npm/@devella/web@0.1/dist/index.js",
      "@devella/core": "https://cdn.jsdelivr.net/npm/@devella/core@0.1/dist/index.js",
      "dompurify": "https://cdn.jsdelivr.net/npm/dompurify@3/dist/purify.es.mjs",
      "perfect-freehand": "https://cdn.jsdelivr.net/npm/perfect-freehand@1/dist/esm/index.mjs",
      "rbush": "https://cdn.jsdelivr.net/npm/rbush@4/index.js",
      "quickselect": "https://cdn.jsdelivr.net/npm/quickselect@3/index.js"
    }
  }
</script>
<script type="module">
  import '@devella/web';
</script>
```

## Usage

Importing the package registers `<devella-canvas>`. Give it a size; it fills its box.

```html
<devella-canvas autosave="my-notes" style="display: block; height: 100vh"></devella-canvas>

<script type="module">
  import '@devella/web';
</script>
```

With `autosave="<key>"` the element keeps the document in IndexedDB under that key and shows it again on the next visit. To save it yourself instead, set `document` and listen for `devella-change`:

```js
import '@devella/web';

const canvas = document.querySelector('devella-canvas');
const saved = localStorage.getItem('notes');
if (saved) canvas.document = JSON.parse(saved);
canvas.addEventListener('devella-change', (event) => {
  localStorage.setItem('notes', JSON.stringify(event.detail.document));
});
```

### Attributes and properties

| | |
| --- | --- |
| `autosave` | Key to autosave the document under in IndexedDB. Removing it turns autosave off. |
| `theme` | `system` (default), `light` or `dark`. |
| `document` | The current document, or a saved one to show. It is validated and migrated from older schema versions; undo history starts over. |
| `fonts` | Extra fonts, or replacements for bundled ones: `[{ name: 'Caveat', url: '/fonts/caveat.woff2' }]`. |
| `svgSanitizer` | Cleans imported SVG files. DOMPurify with its SVG profile by default; it can be replaced but not turned off. |
| `assets` | Where picture files are kept, for example on your own server ([below](#pictures-on-your-own-server)). In this browser's IndexedDB by default. |
| `fileSaver` | A function that saves the files the built-in UI makes (exports and `.devella` files), for example into your app's own storage. It gets a `File` and may return a promise. Without it the browser downloads them ([saving files yourself](../core/README.md#saving-files-yourself)). |
| `toolbar`, `ui` | `toolbar = false` hides the built-in UI, `ui = { zoom: false }` parts of it, and `ui = { zoom: 'collapsed' }` tucks the zoom bar into the left edge; read when the element joins the page. `ui = { insets: { bottom: 56 } }` keeps the UI and the watermark clear of a bar drawn over the canvas, and applies at once ([host bars and safe areas](../core/README.md#host-bars-and-safe-areas)). |
| `editor` | The full editor API from `@devella/core` while the element is on the page, for example `await canvas.editor.export({ format: 'pdf' })`. |

### Events

| Event | `detail` |
| --- | --- |
| `devella-change` | `{ document, origin }` after a burst of edits, or at once when the user leaves the canvas (`origin` is `user`, `api` or `undo`). |
| `devella-themechange` | `{ theme, resolved }`: the setting and the tone it gives now (`light` or `dark`). |
| `devella-restore` / `devella-save` | `{ key, document }` when autosave shows or stores a document. |
| `devella-autosave-error` | `{ key, error, step }` when IndexedDB fails. |

### Pictures on your own server

A document does not contain its picture files, only where they are kept. By default that is this browser, so a document you save on a server opens without its pictures on another device. Give the canvas a store of your own, before you set its `document`:

```js
// A ref comes from the document, which someone else may have made: only a hash goes into the address.
const url = (ref) => {
  if (!/^[0-9a-f]{64}$/.test(ref)) throw new Error('Not a picture');
  return `/api/pictures/${ref}`;
};

canvas.assets = {
  kind: 'proxy',
  async put(file, { hash }) {
    const response = await fetch(url(hash), {
      method: 'PUT',
      // Only if it is not there yet: the server answers 412 when it is, and keeps the one it has.
      headers: { 'Content-Type': file.type, 'If-None-Match': '*' },
      body: file,
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok && response.status !== 412) {
      throw new Error(`Upload failed: ${response.status}`);
    }
    return hash;
  },
  async get(ref) {
    const response = await fetch(url(ref), { signal: AbortSignal.timeout(60_000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Download failed: ${response.status}`);
    return response.blob();
  },
};
canvas.document = saved;
```

- **`kind`** is `'proxy'` for files behind your own server. The document records it.
- **`put`** gets the picture as it is kept and `{ hash, mime, width, height, owner }`, where `owner` is the document's id. It resolves to the `ref` the document records: a string that is enough to find the file again, also from another canvas, because a pasted picture keeps its `ref`. Use a key, not an address that expires. The same picture has the same `hash` (64 hex digits), so it needs to be kept only once.
- The type of a picture is `image/webp` or, for an SVG, `image/svg+xml`. Safari cannot make WebP and sends `image/png` or `image/jpeg`, and a `.devella` file can also hold `image/gif`. A server that checks the type has to take all five.
- The picture appears once `put` resolves, and the user can go on meanwhile. When `put` rejects, the UI says that the picture could not be saved, the [`imageproblem` event](../core/README.md#pictures-that-could-not-be-imported) fires, and nothing is added. An upload that never ends holds up the pictures and exports after it, so give it a time limit. Pictures are sent a few at a time. Opening a `.devella` file sends its pictures, then asks for them again as they are drawn. The editor shows that meanwhile, with a Cancel button, and cannot be used until the file is open. When the user cancels, or your page changes the document, loads another one or opens another file, the file is not opened, and the pictures sent so far stay in your store. With `toolbar = false` nothing covers the canvas: show it yourself while `getActivity().opening` of the `editor` is not null, and offer `cancelImport()`. A picture still being uploaded when the canvas goes, or when another document or a `.devella` file takes the place of the one it was added to, is not added, and no event tells you so.
- **`get`** resolves to the file, or to `null` when there is none. A few files are asked for at a time, so give this a time limit too. When it rejects, the picture shows as missing, and is asked for again by the next export or when the canvas is made again.
- **`retain(owner, used)`** is optional and tells you which pictures (by `hash`) the open document still needs, undo included. It does not know about other tabs, other people or older versions you keep, so do not delete files on a server by it. Go by the `assets` of the documents you have saved. The next picture and the next `.devella` file wait until it is done, so give a request made here a time limit as well. A store on this device that deletes files by it can have **`handOver(from, to)`** as well, which makes the files of one owner those of another. The pictures of a `.devella` file are then put for a stand-in, and let go of when the file is not opened after all. If the tab is closed in the middle, that is left to your store: `standInAge(owner)` from `@devella/core` tells how old a stand-in is.

On the server, never replace a picture that is there. The `hash` is that of the file the user added, not of the picture sent, so the two cannot be checked against each other, and a `.devella` file made to do harm can send any picture under a hash that other documents use. The header in `put` above does not protect you from someone who leaves it out. For the same reason, keep the pictures of different users or teams apart.

Check who is asking in both directions, and the type and size of what is sent. Send `Content-Security-Policy: sandbox` with the files: someone can upload an SVG file without this editor, and opened by its address it would run its scripts on your site.

The bucket (S3, R2) stays private that way: only your server has its keys.

### Stored in this browser

Without a store of your own, `<devella-canvas>` keeps picture files in the IndexedDB database `devella-assets`. It keeps the icon packs users make in the Library in `devella-icon-packs`. Both are shared by every canvas on the site. `indexedDbAssets()` and `indexedDbIconPacks()` give the same stores to `createEditor` from `@devella/core`.

## Browser support

Chrome, Edge and other Blink browsers and Firefox and other Gecko browsers: last 2 versions. Safari and every browser on iPhone and iPad: 16.4 and later.

## License

MIT. The bundled fonts are under the SIL Open Font License 1.1; see `NOTICE`.
