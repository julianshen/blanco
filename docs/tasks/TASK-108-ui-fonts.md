# TASK-108: self-host Inter and Noto Sans TC for the UI (R-27 C, owner 2026-12-02)

The owner chose Inter for Latin and Noto Sans TC for Traditional Chinese as the UI font. Codex is
adding the `font.ui` token in TASK-106: `"Inter", "Noto Sans TC", -apple-system,
BlinkMacSystemFont, "Segoe UI", "PingFang TC", sans-serif`. The canvas object font is not part of
this task.

Constraints (design-system.md Typography, arch p12, ADR-02): the UI must render Traditional
Chinese; anything needed offline must be in the offline cache before "Ready offline" is shown; no
third-party font CDN at runtime (the demo is local-first and works offline).

## Work

1. Add self-hosted font packages to `apps/demo` only (for example `@fontsource-variable/inter` and
   a Noto Sans TC package that ships `unicode-range` split woff2 files). Both fonts are SIL OFL;
   record the licence. The SDK packages must not import fonts: a host chooses its own fonts, and
   `packages/react` reads only the `font.ui` token.
2. Load them in the demo with `font-display: swap`, and make sure the offline cache (Workbox
   config in `apps/demo/vite.config.mjs`) includes every font file the demo can request, so a
   board opened offline renders Chinese text in Noto Sans TC, not a fallback, after "Ready
   offline".
3. Measure and report: total font bytes added to the offline cache, bytes downloaded on first
   load of the start screen and of a board with only Latin text, and with Chinese text. If the
   offline cache grows by more than 12 MB, stop and report before wiring it in, with options.
4. `packages/react/src/board.tsx` uses `system-ui` directly; switch it to the `font.ui` token once
   TASK-106 lands (I will tell you), and find any other hard-coded font family in
   `packages/react`, plugins and `apps/demo/src`.

Write: `apps/demo` (package.json, font setup, vite config, CSS), `packages/react/src` and plugin
`src/` only for font-family use, new tests named `ui-font*.test.ts` and
`apps/demo/e2e/ui-font.test.ts`, the root lockfile. Never check out, restore or stash any file.

## Tests (cite R-27, ADR-02)

- Browser: the header and inspector compute `Inter` for Latin text and render a Chinese string
  (for example 「走路時間」) with Noto Sans TC (check `document.fonts` loaded faces).
- Offline: after "Ready offline", go offline, reload, and Chinese text still uses Noto Sans TC.
- Mutation: drop the font files from the offline cache; the offline test fails.

`VITEST_MAX_WORKERS=3 npm run check`, the default and offline suites (ports 4173 and 4174 are
busy: disposable copy on other ports, say so). Desktop and phone screenshots of the header and
inspector with English and Chinese text. Physical devices not verified.

## Report

`docs/tasks/reports/TASK-108-opencode.md`, Prettier-formatted, with the byte measurements.
