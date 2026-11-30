# TASK-60 Remote change attribution

## Files

- `packages/session/src/contracts.ts` adds optional author and history attribution to `Change`.
- `packages/session/src/contract.test.ts` checks the optional plain-data type.
- `packages/shared-client/src/shared-adapter.ts` adds attribution from authority commits and
  preserves authors during catch-up and correction.
- `packages/shared-client/src/shared-adapter.test.ts` covers remote and own commits, catch-up,
  a subscriber submitting during delivery, and checkpoint correction.
- `packages/local/src/local.test.ts` checks absence of attribution for local adapter
  notifications, including a rollback.
- `packages/react/src/change-attribution.tsx` holds per-board attribution, expires captions, and
  retains the author and pre-delete display name for the drafts banner.
- `packages/react/src/board-provider.tsx` creates and disposes the per-board attribution store.
- `packages/react/src/board-chrome.tsx` supplies attribution to the drafts banner.
- `packages/react/src/panels.tsx` shows the desktop caption outside the input subtree.
- `packages/react/src/phone-sheet.tsx` shows the caption below the sheet heading.
- `packages/react/src/drafts.tsx` names the remote deleter and the deleted object when known.
- `packages/react/src/test-fake-session.ts` lets React tests deliver session changes.
- `packages/react/src/inspector.test.tsx` covers remote versus local changes, affected IDs,
  expiry, and focused input identity.
- `packages/react/src/drafts.test.tsx` covers the named deletion banner, phone focus, and
  attribution isolation between two providers with the same object IDs.
- `docs/tasks/reports/TASK-60-codex.md` records evidence and the wire contract gap.

## Exports

- The session's `Change.attribution?` contains the plain model `Actor` and an optional string
  `description`. Local notifications and commits by the same actor omit the property.
- `createChangeAttributionStore`, `ChangeAttributionStore`, and `AttributionLine` are internal to
  React and are available only through internal module imports.

## Commands

Red checks before implementation

```text
$ npm run typecheck -w @blanco/session
src/contract.test.ts(469,23): error TS2339: Property 'attribution' does not exist on type 'Change'.

$ npx --no-install vitest run packages/shared-client/src/shared-adapter.test.ts packages/react/src/inspector.test.tsx packages/react/src/drafts.test.tsx -t TASK-60 --no-color
Tests  4 failed | 77 skipped (81)
```

The initial React failures showed the absent caption and the banner's generic “Deleted” reason.
The initial shared failures showed the absent author and the aggregated catch-up change. The
catch-up probe was corrected to reconnect with a contiguous buffered prefix, which failed
with one unattributed change. The phone isolation probe separately failed on the absent
caption. The follow-up reentrancy probe failed with only the first author's notification before
nested submissions were queued behind the current delivery.

Scoped done-check

```text
$ npx --no-install vitest run packages/session packages/shared-client packages/local packages/react --no-color
Test Files  18 passed (18)
     Tests  248 passed (248)

$ npm run typecheck -w @blanco/session -w @blanco/shared-client -w @blanco/local -w @blanco/react
> @blanco/react@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
(exit 0 in all four workspaces)

$ npx --no-install eslint packages/session packages/shared-client packages/local packages/react --max-warnings 0
(exit 0, no output)

$ npx --no-install prettier --check packages/session packages/shared-client packages/local packages/react docs/tasks/reports/TASK-60-codex.md
Checking formatting...
All matched files use Prettier code style!

$ git diff --check -- packages/session packages/shared-client packages/local packages/react
(exit 0, no output)
```

## Guesses

- The caption expires after five seconds from delivery. The draft banner can still name the
  deleter after the caption expires. Deletion metadata lives with the provider for the current
  epoch. The fallback is “Deleted” for an attribution-free change or a previously persisted
  draft whose deletion this view never observed.
- The caption inflects the leading word of a history description. It uses “updated” without a
  description and the shape's display label for the object type. Structured verbs or localized
  history descriptions would need a separate contract.
- Catch-up installs and rebases the whole contiguous prefix before notifying subscribers. It
  groups affected IDs by their latest commit attribution and publishes the same snapshot for
  each group. That keeps unrelated replayed IDs and own transactions out of an author's group.

## Contract problems

- `CommitFrame` has `actor` and no declared history description. The current authority does
  not send one. Within the assigned scope, the shared adapter copies an optional string
  `description` when it is present on the received frame. The regression injects that field
  into the test authority's frame. “Updated” is the result against the current authority.
  End-to-end history verbs require an agreed wire field and authority support.

## New strings

- “{name} just {verb} this {object}.”, including “Ian just updated this card.” when the
  authority gives no description.
- “{name} deleted {object}” in the draft banner. It uses the object's pre-delete title or
  display name. A blank actor name falls back to the actor ID.

## Not verified

- React execution was in jsdom. Real-browser screen reader, device, and visual checks were
  outside the unit run.
- History descriptions were tested with injected frames. Live authority delivery of that
  field remains pending the wire contract.
