# TASK-34 U-01 Org UI fixes

## Fixes

- **RV34-ORG-01.** The position inspector and phone sheet offer deletion with a successor or root resolution when a position has reports. Confirmation submits one transaction containing the report reassignments and removal. It rechecks the current manager, report IDs, successor and editability. The browser test covers cancellation without writes, a successor outside the subtree, a promoted direct report, and root reassignment.
- **RV34-ORG-02.** A position change resets the inspector state. A move confirmation records the source, expected manager and target IDs and validates the relationship again on confirmation. An intervening manager change dismisses the stale confirmation and requires a fresh choice.
- **RV34-ORG-03.** The inspector subtree is keyed by position ID, so the title field and its composition state belong to that position. The regression test sends composition events across a selection change and checks both scene titles.
- **RV34-ORG-04.** The Org test page mounts the shared phone chrome and uses a single-column layout on phones. A 390 × 844 touch-emulated case opens the registered sheet, searches, checks both manager names and zero submissions before confirmation, and verifies one domain command with both report IDs preserved.
- **RV34-ORG-06.** The surface cancels on matching pointer capture loss or pointer cancellation, releases capture on unmount, and keeps a second pointer from replacing the active gesture. The regression test loses capture mid-drag and releases outside without a preview or a write.

## Open contract issue

**RV34-ORG-05 remains open.** In a temporary fixture I mounted the stock Board.Canvas with the Org plugin and recorded real canvas text draws. The browser assertion for “Engineering director” failed. Canvas drew `blanco.org.position` placeholders. The shared React `registerView` implementation discards registrations, and the shared Konva stage options expose no plugin painter callback. Connecting an Org registration to that stage requires a shared renderer change outside the requested Org paths. The temporary probe is documented here and was kept out of the working tree.

## Files

- `plugins/org/src/delete-position.tsx` holds the deletion flow and atomic transaction.
- `plugins/org/src/inspector.tsx` scopes panel and title state by position and validates pending manager confirmation.
- `plugins/org/src/org-surface.tsx` handles pointer capture loss and cleanup.
- `apps/demo/e2e/org-page.tsx` mounts the phone host and supplies test controls for intervening selection and reparent changes.
- `apps/demo/e2e/org.test.ts` contains the regression tests. No public package exports were added.

## Commands

- Fail-first Chromium run for RV34-ORG-01, 02, 03, 04 and 06 had six expected failures. The separate RV34-ORG-05 Canvas probe failed at the text assertion.
- `npx vitest run plugins/org/src` passed 17 tests across three files.
- `npm run typecheck -w @blanco/plugin-org` passed.
- `npm run typecheck -w @blanco/demo` passed.
- `npx eslint plugins/org apps/demo/e2e/org-page.tsx apps/demo/e2e/org.test.ts --max-warnings 0` passed.
- `npx prettier --check plugins/org apps/demo/e2e/org-page.tsx apps/demo/e2e/org.test.ts apps/demo/e2e/org.html` passed.
- `npm run e2e -w @blanco/demo -- e2e/org.test.ts` passed all eight tests in the temporary copy. The copy used a separate localhost port and kept the run artifacts outside the working tree.

## Guesses

- [draft] Promoting a direct report gives it the deleted position's previous manager, or root when the deleted manager was at root. The other direct reports are then reassigned to the promoted position. Existing descendants of the promoted position retain their managers.

## Not verified

Physical device touch and IME, other browser engines, and the shared renderer integration. RV34-ORG-07 and RV34-ORG-08 were outside the requested finding range.
