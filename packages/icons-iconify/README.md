# @devella/icons-iconify

Searches [Iconify](https://iconify.design) online from the Devella Library (Insert → Library). Iconify gathers more than 200,000 open-source icons in a few hundred sets; this extension searches only the sets whose licence you allow, and copies each icon the user places into the document, so documents never depend on the API afterwards.

## Install

```bash
npm install @devella/icons-iconify
```

## Usage

```js
import '@devella/web';
import { registerIconify } from '@devella/icons-iconify';

const canvas = document.querySelector('devella-canvas');
registerIconify(canvas.editor);
```

`<devella-canvas>` and `@devella/core` never load this extension themselves: calling `registerIconify` is the opt-in.

## Network use

- Nothing is requested when the extension is registered or the editor loads.
- The Library shows Iconify as **off**. Before anything is sent, it tells the user that searches go to the API host and that every icon set has its own licence; the user turns it on (and off again) in the Library. The choice is kept in the editor's `preferences` (`localStorage` by default).
- Once it is on, the Library searches shortly after the user stops typing: one request for the set list (once), one search, and one request per set for the icons found. Only the search text and the ids of the allowed sets are sent.
- Placed icons are sanitized by the editor's `svgSanitizer` and copied into its asset store, with their set and licence in `asset.source`.

## Licences

Every Iconify set has its own licence. Most are MIT, Apache 2.0, ISC or CC BY, but some ask that adapted work keep the same licence (CC BY-SA, GPL) and a few allow no commercial use (CC BY-NC). By default only sets under these licences are searched:

`MIT`, `Apache-2.0`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `CC0-1.0`, `Unlicense`, `CC-BY-3.0`, `CC-BY-4.0`, `OFL-1.1`

Sets under any other licence, or with none stated, are never searched, shown or placed. CC BY icons are marked "Credit the author" in the Library: credit their authors where you use them. You decide which licences your product can accept; check them before you widen the list.

## Options

```js
registerIconify(canvas.editor, {
  apiHost: 'https://icons.example.com', // a self-hosted Iconify API; default https://api.iconify.design
  licenses: [...DEFAULT_LICENSES, 'CC-BY-SA-4.0'], // SPDX ids allowed
  sets: { allow: ['lucide', 'logos', 'simple-icons'], block: [] }, // prefixes; licences still apply
  limit: 64, // results per search, 32 to 999
});
```

| Option | Default | |
|---|---|---|
| `apiHost` | `https://api.iconify.design` | The [Iconify API](https://iconify.design/docs/api/) to ask. It is open source and can be [hosted](https://iconify.design/docs/api/hosting.html) on your own servers, for an intranet or to keep searches in house. |
| `licenses` | `DEFAULT_LICENSES` | SPDX ids of the licences whose sets may be searched. |
| `sets.allow` | all listed sets | Only these sets. Naming a set also allows one Iconify marks as hidden or unmaintained. |
| `sets.block` | none | Never these sets. |
| `limit` | `64` | Results per search. |
| `id`, `label` | `iconify`, `Iconify` | The source's id and the name the Library shows. |
| `fetch` | global `fetch` | Used for every request. |

Sets in Iconify's Logos and Programming categories are searched from the Logos tab, every other set from the Icons tab.

`iconifySource(options)` gives the source without registering it, for `editor.registerIconSource`. `setAllowed`, `needsCredit` and `DEFAULT_LICENSES` are exported for hosts that show the rules themselves.

## License

MIT. Iconify is a separate project; the icons come under their own licences, as above.
