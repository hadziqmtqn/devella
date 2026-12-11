# Bundled fonts

The six handwriting fonts Devella ships with, so it never loads fonts from the internet. Each is
licensed under the SIL Open Font License 1.1; its `OFL.txt` holds the copyright line and the
licence. They are not covered by Devella's MIT licence.

| Family | File | Weights | Bytes |
| --- | --- | --- | --- |
| Patrick Hand (default) | `patrick-hand/patrick-hand-latin-400-normal.woff2` | 400 | 23,944 |
| Caveat | `caveat/caveat-latin-wght-normal.woff2` | 400–700 (variable) | 74,932 |
| Gochi Hand | `gochi-hand/gochi-hand-latin-400-normal.woff2` | 400 | 19,908 |
| Kalam | `kalam/kalam-latin-400-normal.woff2` | 400 | 22,336 |
| Kalam | `kalam/kalam-latin-700-normal.woff2` | 700 | 22,144 |
| Playpen Sans | `playpen-sans/playpen-sans-latin-400-normal.woff2` | 400 | 80,132 |
| Playpen Sans | `playpen-sans/playpen-sans-latin-600-normal.woff2` | 600 | 82,112 |
| Pacifico | `pacifico/pacifico-latin-400-normal.woff2` | 400 | 32,280 |

## Source

Copied unchanged from the Fontsource npm packages, version 5.3.0 (Playpen Sans: 5.3.1), which republish the Latin
subset woff2 files that Google Fonts serves: `@fontsource/patrick-hand`,
`@fontsource-variable/caveat`, `@fontsource/gochi-hand`, `@fontsource/kalam`,
`@fontsource/playpen-sans` and `@fontsource/pacifico`. Each tarball matched its npm `dist.integrity` hash. Each `OFL.txt` is
that package's `LICENSE`.

SHA-256:

```
ac5bc9033b2572bf84d39f7150c1634e37ed16e8dbee632d6d0bceac0bbf0199  patrick-hand/patrick-hand-latin-400-normal.woff2
891951df5e8b5b0f0bc760d31375405e795c666b5add70437de12d4a6482b33f  caveat/caveat-latin-wght-normal.woff2
8851738d8167bd0384db9dee1df6e5b5e2f9221e613e3466cdea19587a81d7b6  gochi-hand/gochi-hand-latin-400-normal.woff2
954410601a823f37e219f7930b7446f86afa15621326a7078d56fb9c910135cb  kalam/kalam-latin-400-normal.woff2
252063af6ade8b9a744cde4ddad0fc21ea53b8ba711eed121a0c2e8610ea9c93  kalam/kalam-latin-700-normal.woff2
0501cbd3556c27d1ecd7476df25ec616754fc646c43b4f37cbe0b3007ad61baa  playpen-sans/playpen-sans-latin-400-normal.woff2
39ae2ac84a212e4a3cda6af8364b6a70f81fcd3e367b941c7bfb2c4508388448  playpen-sans/playpen-sans-latin-600-normal.woff2
99ec044ad9040a708e38f90ebd5984ca03fc46afeee26d5c77c4769c66ed89e2  pacifico/pacifico-latin-400-normal.woff2
```

## How the editor uses them

`src/fonts.ts` points at these files with `new URL('../fonts/…', import.meta.url)`. That path is
the same from `src/` and from `dist/`, and bundlers (Vite, webpack, Parcel) copy each file into
the host's own build. When an editor mounts, it adds one `FontFace` per file to
`document.fonts`; the browser downloads a file only when text first uses it.

Gochi Hand reserves the font names "Gochi" and "Gochi Hand" (OFL section 3). The file here is the
one Google Fonts serves, unmodified. If you subset or convert it yourself, give it another name.
