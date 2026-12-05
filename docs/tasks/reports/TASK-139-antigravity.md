# TASK-139: fix `resize-transform.test.ts` overlay pixel race

## Root cause

`apps/demo/e2e/resize-transform.test.ts:234` (`G-17: drawn handles keep their size.handle.size screen width across zoom`) called `measure()`, which read the Konva overlay canvas pixels in a single `page.evaluate(...)` immediately after `selectByClick` and `wheel` zoom. Under full-suite load, the overlay layer can still be unpainted on the first read, throwing `No handle pixels on the overlay`.

A search across `apps/demo/e2e/` for other `getImageData` / `toDataURL` / `getContext("2d")` canvas reads found one other one-shot live canvas read right after node creation: `apps/demo/e2e/insert-placement.test.ts:118` (`G-17: a new section is 480 × 320 with a visible canvas title`). Other live canvas pixel checks (`org.test.ts`, `presence.test.ts`, `assets.test.ts`, `asset-regressions.test.ts`, `connector-gestures.test.ts`, `shared-server.test.ts`) already poll via `expect.poll(...)`, or read offscreen PNG-decoded canvases (`files.test.ts`).

## Fixes

- `apps/demo/e2e/resize-transform.test.ts`: updated `measure()` to poll the overlay canvas handle pixel run length via `expect.poll(...)` until handle pixels are present (`> 0`), keeping the existing `8–11 px` bounds assertions unchanged and without sleeps, retries, or loosened bounds.
- `apps/demo/e2e/insert-placement.test.ts`: wrapped the section title strip `getImageData` check in `expect.poll(...)` with `.toBeGreaterThan(20)`.

## Verification (in `/tmp/blanco-t139` from `b2a05b4`, ports `4500`/`4501` excluded)

- `npx playwright test -c apps/demo/playwright.config.mjs apps/demo/e2e/resize-transform.test.ts -g "drawn handles keep their size.handle.size" --repeat-each=30 --workers=6`: **30 passed (17.2s)**.
- `npx playwright test -c apps/demo/playwright.config.mjs apps/demo/e2e/insert-placement.test.ts`: **4 passed (5.5s)**.
- **Mutation check:** mutating `packages/konva/src/stage.ts` (`handleMetrics.handle / zoom` → `handleMetrics.handle`) caused `resize-transform.test.ts:234` to fail (**KILLED**).
- `npm run format:check`, `npm run lint`, and `npm run typecheck -w @blanco/demo`: passed.

Patch against `b2a05b4`: `/tmp/blanco-task139-evidence/task139.patch`.
