# TASK-37 Flake Fix: `apps/demo/e2e/files.test.ts`

## Root Cause

In `apps/demo/e2e/files.test.ts` (`D-02, A-01: native import opens a new board, survives reload, and keeps the original`), after reloading the imported board (`#board/<importedId>`), the test called `await page.goto(originalUrl)` (`#board/<originalId>`), then immediately checked:

```ts
await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
expect(canonicalJson(await page.evaluate(() => window.__blancoTest!.snapshot()))).toBe(
  canonicalJson(original),
);
```

Because `originalUrl` differs only in the URL hash (`#board/<originalId>`), `page.goto(originalUrl)` is a same-origin hash-only navigation: Playwright resolves `goto()` as soon as `hashchange` is dispatched, while `apps/demo/src/index.tsx` is still asynchronously closing the imported board and opening the original board. During that window, the previously mounted imported board still displays `Save state: Saved locally`, so the status assertion passed immediately on the stale board and `window.__blancoTest!.snapshot()` read the imported board's ID instead of `original.id`.

## Fix

- [files.test.ts](file:///Users/julianshen/prj/blanco/apps/demo/e2e/files.test.ts#L115-L122): After `await page.goto(originalUrl)`, wait for the observable board switch (`expect.poll(() => page.evaluate(() => window.__blancoTest!.snapshot().id)).toBe(original.id)`) before asserting `Save state` and comparing the full `canonicalJson` snapshot.
- No app code changes were needed.

## Verification

- `npx prettier --check apps/demo/e2e/files.test.ts docs/tasks/reports/TASK-37-flake-antigravity.md`: **passed**
- `npx eslint apps/demo/e2e/files.test.ts --max-warnings 0`: **exited 0, zero warnings**
- `npm run e2e -w @blanco/demo -- e2e/files.test.ts --repeat-each 20`: **80 passed (58.7s)**
