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
| `fileSaver` | Saves the files the built-in UI makes (exports and `.devella` files): `(file) => …`, which may return a promise. Without it the browser downloads them ([saving files yourself](../core/README.md#saving-files-yourself)). |
| `toolbar` | `false` hides the whole built-in UI. |
| `ui` | Hides parts of the built-in UI, for example `{ zoom: false }`. `{ zoom: 'collapsed' }` tucks the zoom bar into the left edge. `{ insets: { bottom: 56 } }` keeps it clear of a bar drawn over the canvas ([host bars and safe areas](../core/README.md#host-bars-and-safe-areas)). |
| `className`, `style`, `id` | On the wrapping `<div>`. |

Changing `toolbar` or `ui` (except `ui.insets`) rebuilds the editor with the current document (undo history starts over). The other props are applied as they change, without remounting.

### Callbacks

`onReady(editor)`, `onChange({ document, origin })`, `onThemeChange`, `onSelectionChange`, `onToolChange`, `onViewportChange`, and for autosave `onRestore`, `onSave` and `onAutosaveError`. The latest callback is always called; changing one does not re-subscribe anything.

`onChange` is called once a burst of edits is over: 250 ms after the last one, or at once when the user presses something outside the canvas, moves the focus out of it, or uses a shortcut with Ctrl, Cmd or Alt. So the last edit reaches you before your own click handler runs.

After an unmount it is not called any more, because your code may be showing another note by then. An edit from the last 250 ms is therefore not sent when your code unmounts the component without such a press or shortcut: from a timer, at the end of a request, at a plain key such as Escape, or when the user goes back in the browser. To keep it, save `editor.current.getDocument()` first. `autosave` stores it either way.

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
