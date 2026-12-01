# TASK-92 report: Workshop point/count plural

Status: implemented and verified. Only `plugins/workshop/src` UI files and this report were
edited. No rule, app, shared-client, or wire/HTTP file changed.

## Change

Added `plugins/workshop/src/labels.ts` with one helper:

```ts
countLabel(count, singular, (plural = `${singular}s`));
```

Zero uses the plural; one uses the singular; every other count uses the plural. The helper is
used for every count-plus-noun string in the Workshop UI that had the repeated manual pattern:

- `views.tsx`: round budget and both vote counts.
- `workshop-surface.tsx`: round summary (`n points per member · n ideas`), inline vote count.
- `inspector.tsx`: sticky total vote count, `Candidates (n ideas)`, and candidate total vote
  count.

The fixed strings now read, for example, `1 point per member · 1 idea`, `0 points per member ·
  2 ideas`, and `1 vote` / `0 votes`. No other copy changed. The `apps/demo` timed fixture uses a
budget of 3, so its existing `points per member · .* ideas` assertion remains valid and needed
no edit.

## Tests

- `plugins/workshop/src/labels.test.ts` — helper at 0, 1 and 2 for points, ideas and votes,
  including the zero plural.
- `plugins/workshop/src/workshop-ui.test.tsx` — component summary with budget 1 and budget 3:
  `1 point per member · 1 idea · No deadline` and `3 points per member · 1 idea · No deadline`.
  Cites U-02.
- Existing inline vote tests still assert `1 vote` and `0 votes`.

## Verification

Current tree:

```text
npm run check
Test Files  107 passed (107)
     Tests  1319 passed (1319)
```

The Workspace default port 4173 was occupied by the concurrent work, so the surface suite ran in
a fresh disposable copy on port 4285:

```text
npx playwright test -c playwright.config.mjs e2e/workshop.test.ts
7 passed
```

Added a temporary screenshot spec in the disposable copy; it also passed and was deleted:

```text
npx playwright test -c playwright.config.mjs e2e/workshop.test.ts e2e/task92-screenshot.spec.ts
7 passed + 1 screenshot test passed
```

The desktop and phone images both show `1 point per member · 3 ideas`:

- `/tmp/blanco-task92-evidence/workshop-desktop-budget1.png` (1100 × 776)
- `/tmp/blanco-task92-evidence/workshop-phone-budget1.png` (390 × 1005)

Physical devices were not verified; these are Chromium desktop and phone-viewport screenshots.
The disposable run copy was deleted.
