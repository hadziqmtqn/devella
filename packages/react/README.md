# @devella/react

The [Devella](https://github.com/hadziqmtqn/devella) notes canvas as a React component: a thin wrapper around `<devella-canvas>` from [`@devella/web`](https://www.npmjs.com/package/@devella/web). React 18.2 or later.

[Try the demo](https://play.devella.bekenweb.com/react.html) · [Documentation](https://devella.bekenweb.com/docs/react)

## Install

```bash
npm install @devella/react
```

pnpm, Yarn and Bun work the same way (`pnpm add`, `yarn add`, `bun add`); in Deno, `deno add npm:@devella/react`.

## Usage

```jsx
import { DevellaCanvas } from '@devella/react';
import { useRef, useState } from 'react';

export function Notes() {
  const [document, setDocument] = useState(() => loadSaved());
  const editor = useRef(null);

  return (
    <DevellaCanvas
      ref={editor}
      document={document}
      onChange={(event) => {
        setDocument(event.document);
        save(event.document);
      }}
      theme="system"
      style={{ height: '100vh' }}
    />
  );
}
```

The component renders a `<div>` that the editor fills, so give it a size. Passing back the document from `onChange` loads nothing and keeps undo history. A different document loads and starts history over. Or set `autosave="<key>"` to let the element keep the document in IndexedDB.

`ref` gives the full editor API from `@devella/core` once the editor is mounted (`null` before), for example `editor.current.setTool('pen')` or `await editor.current.export({ format: 'pdf' })`.

### Props

| Prop | |
| --- | --- |
| `document` | A saved document to show (any schema version this build reads). |
| `autosave` | Key to autosave the document under in IndexedDB. |
| `theme` | `system` (default), `light` or `dark`. |
| `fonts` | Extra fonts, or replacements for bundled ones. |
| `svgSanitizer` | Cleans imported SVG files; DOMPurify by default, and it cannot be turned off. |
| `assets` | Where picture files are kept, for example on your own server ([below](#pictures-on-your-own-server)). In this browser's IndexedDB by default. |
| `fileSaver` | Saves the files the built-in UI makes (exports and `.devella` files): `(file) => …`, which may return a promise. Without it the browser downloads them ([saving files yourself](../core/README.md#saving-files-yourself)). |
| `toolbar` | `false` hides the whole built-in UI. |
| `ui` | Hides parts of the built-in UI, for example `{ zoom: false }`. `{ zoom: 'collapsed' }` tucks the zoom bar into the left edge. `{ insets: { bottom: 56 } }` keeps it clear of a bar drawn over the canvas ([host bars and safe areas](../core/README.md#host-bars-and-safe-areas)). |
| `className`, `style`, `id` | On the wrapping `<div>`. |

Changing `toolbar` or `ui` (except `ui.insets`) rebuilds the editor with the current document (undo history starts over). The other props are applied as they change, without remounting.

### Callbacks

`onReady(editor)`, `onChange({ document, origin })`, `onThemeChange`, `onSelectionChange`, `onToolChange`, `onViewportChange`, and for autosave `onRestore`, `onSave` and `onAutosaveError`. The latest callback is always called; changing one does not re-subscribe anything.

`onChange` is called once a burst of edits is over: 250 ms after the last one, or at once when the user presses something outside the canvas, moves the focus out of it, or uses a shortcut with Ctrl, Cmd or Alt. So the last edit reaches you before your own click handler runs.

After an unmount it is not called any more, because your code may be showing another note by then. An edit from the last 250 ms is therefore not sent when your code unmounts the component without such a press or shortcut: from a timer, at the end of a request, at a plain key such as Escape, or when the user goes back in the browser. To keep it, save `editor.current.getDocument()` first. `autosave` stores it either way.

### Pictures on your own server

A document does not contain its picture files, only where they are kept. By default that is this browser, so a document you save on a server opens without its pictures on another device. Pass a store of your own:

```jsx
// A ref comes from the document, which someone else may have made: only a hash goes into the address.
const url = (ref) => {
  if (!/^[0-9a-f]{64}$/.test(ref)) throw new Error('Not a picture');
  return `/api/pictures/${ref}`;
};

const pictures = {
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

<DevellaCanvas assets={pictures} document={document} onChange={save} />;
```

What each part has to do, and what to check on the server, is in the [README of `@devella/web`](../web/README.md#pictures-on-your-own-server).

The latest `assets` is always called, so a store made in your component can use the current session. Pictures already looked for are not looked for again until a document is loaded: then only those stay that came from the same `assets` object, for the same document. So keep one object for as long as you can (`useMemo`), or every document you pass asks for all its pictures anew. A picture still being uploaded when the canvas goes, or when a change of `toolbar` or `ui` rebuilds it, is not added.

### Several notes

Give each note a component of its own, with its own state and a `key`:

```jsx
function Note({ id }) {
  const [document, setDocument] = useState(() => load(id));

  return (
    <DevellaCanvas
      document={document}
      onChange={(event) => {
        setDocument(event.document);
        save(id, event.document);
      }}
      style={{ height: '100vh' }}
    />
  );
}

<Note key={id} id={id} />;
```

`onChange` then always saves to the note it came from, also while you are loading the next one.

## Server rendering

On the server the component renders only its empty `<div>`. The custom element is defined and the editor mounted in the browser, after hydration. The package is marked `'use client'`, so it can be imported from Next.js server components too, without a dynamic import.

## License

MIT. The bundled fonts are under the SIL Open Font License 1.1; see `NOTICE`.
