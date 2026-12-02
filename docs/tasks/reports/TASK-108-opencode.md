# TASK-108 report: self-hosted UI fonts

Status: implemented and verified. No commit made. Step 4 ran after TASK-106 landed as `98eecf1`
(`font.ui` is in `@blanco/theme`).

## Fonts and licence

`apps/demo` depends on `@fontsource-variable/inter@^5.3.0` and
`@fontsource-variable/noto-sans-tc@^5.3.1`. Both packages ship SIL OFL-1.1 fonts; the licence
record is `apps/demo/FONT-LICENSES.md`, and `ui-font.test.ts` checks the package metadata and
`LICENSE` files. No SDK package imports a font package; only `apps/demo` loads them.

## Loading and offline cache

- `apps/demo/src/fonts.css` imports both `wght.css` variable-face sets. The package faces already
  use `font-display: swap` and `unicode-range`.
- A small PostCSS plugin in `apps/demo/vite.config.mjs` renames the package families
  `'Inter Variable'` and `'Noto Sans TC Variable'` to the `font.ui` names `Inter` and
  `Noto Sans TC`, so the token resolves to the self-hosted files rather than a system fallback.
- `assetsInlineLimit` keeps every `woff2` as a file instead of an inline data URL. Workbox's
  `globPatterns: ["**/*"]` then precaches all 115 font files; the built `sw.js` contains 115
  `.woff2` entries.
- `apps/demo/src/index.tsx` sets `--demo-font-ui` from `font.ui`. `start.css` and
  `shared-board.tsx` use the token instead of `system-ui`.
- `packages/react/src/board.tsx` and `chrome-styles.ts` use `font.ui`. No other hard-coded UI font
  family remains in `packages/react/src`, `plugins/*/src` or `apps/demo/src`. The Konva canvas
  object font is out of scope.

## Measurements

Production build, Chromium, fresh context per case. Bytes are the font response bodies actually
downloaded; the offline cache is the sum of the emitted `woff2` files.

| Item                                            | Bytes     | Files | Notes                                                         |
| ----------------------------------------------- | --------- | ----- | ------------------------------------------------------------- |
| Font bytes added to the offline cache           | 4,495,344 | 115   | 4.29 MiB; Noto 4,276,832 (4.08 MiB), Inter 218,512 (0.21 MiB) |
| First load, start screen                        | 48,256    | 1     | Inter latin only                                              |
| First load, board with Latin text               | 48,256    | 1     | Inter latin only                                              |
| First load, board with Chinese title (走路時間) | 216,112   | 4     | Inter latin plus three Noto Sans TC unicode-range files       |

The full Workbox precache is 5,749.03 KiB including the app; the font share is 4.29 MiB, below the
12 MB stop threshold. No options were needed.

## Tests

- `apps/demo/src/ui-font.test.ts`, citing R-27 and ADR-02: both packages have swap and
  `unicode-range` faces, every source is local and exists, both licences are OFL-1.1, and the demo
  uses `font.ui` with both packages imported.
- `apps/demo/e2e/ui-font.test.ts`:
  - the header and inspector compute `Inter` for Latin text and load an Inter face;
  - typing `走路時間` in the inspector loads and checks a `Noto Sans TC` face;
  - a board renamed to `走路時間` renders the header with Noto Sans TC.
- `apps/demo/e2e/ui-font-offline.test.ts`: after "Ready offline", it clears the HTTP cache, goes
  offline, reloads through the service worker, and checks the Chinese title still has a loaded
  Noto Sans TC face. It is excluded from the default Playwright config and included in
  `playwright.offline.config.mjs`.
- Mutation: adding `globIgnores: ["**/*.woff2"]` to the Workbox config made the offline test fail
  with `NetworkError` from `document.fonts.load`; the change was reverted.

## Checks

```text
VITEST_MAX_WORKERS=3 npm run check
Test Files  124 passed (124)
     Tests  1392 passed (1392)
```

Ports 4173 and 4174 were busy. The suites ran through temporary Playwright configs on other ports:

```text
npm run e2e -w apps/demo -- --config /tmp/blanco-task108-playwright.config.mjs (port 4297)
189 passed (2.7m)

npm run e2e -w apps/demo -- --config /tmp/blanco-task108-offline.config.mjs (port 4298)
4 passed (6.0s)
```

Screenshots in `/tmp/blanco-task108-evidence/`:

- `desktop-english-header-chinese-inspector.png`
- `desktop-chinese-header-chinese-inspector.png`
- `phone-english-header-chinese-inspector.png`
- `phone-chinese-header-chinese-inspector.png`

Physical devices were not verified; these are Chromium desktop and phone-viewport screenshots.
TASK-107's in-progress `packages/react` files were not changed except the two font-family lines in
`board.tsx` and `chrome-styles.ts`.
