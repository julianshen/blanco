# TASK-48: isolated drafts UI verification

## Verdict

**Pass with fixes.** The required text-draft flows work: rejection, reload, Copy, Discard, Create new
with a fresh id and no `Draft.ops`, role gating, restore isolation without retransmission, newest-first
ordering with `isolatedAt` ties, per-provider isolation, subscription cleanup, the three-part banner
text, non-colour-only marks, 44 px phone targets and the axe scan. One hard-rule-7 input case and one
test gap remain.

Reproduction ran before the implementation was read. The scoped suite passed 17 files / 212 tests
and the drafts browser fixture passed 3/3 on port 4173, which was free. Adversarial probes were then
written only in the scratch copy
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t48-verify.qk7vVQ`. No repository file
was edited; only this report was added.

## Done-check output

| Command                                                                                                       | Result                                    |
| ------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `npx vitest run packages/react/src packages/local/src packages/shared-client/src`                             | 17 files passed, 212 tests passed         |
| `npm run typecheck -w @blanco/react -w @blanco/local -w @blanco/shared-client -w @blanco/demo`                | all four projects exited 0                |
| `npx eslint packages/react/src packages/local/src packages/shared-client/src apps/demo/e2e/drafts-*`          | exit 0, no diagnostics                    |
| `npx prettier --check packages/react/src packages/local/src packages/shared-client/src apps/demo/e2e/drafts*` | all matched files use Prettier code style |
| `npm run e2e -w @blanco/demo -- e2e/drafts.test.ts --timeout=15000` (`lsof -i :4173` free first)              | 3 passed (2.9 s), Chromium                |

## Findings

### TASK48-01 — Medium — Focused scalar property inputs are still unmounted by a remote delete

**Reproduction.** In the scratch probe, render `Board.Inspector` for a sticky with a scalar prop
`count`, select the object, focus the `input[aria-label="count"]`, type, then emit a remote scene
with the object removed. The inspector falls back to the empty selection: the `count` input is no
longer in the document. The same path covers pose `X`/`Y`/`W`/`H` number fields and scalar
string/boolean props. `InspectorContent.onFocusCapture` only records
`HTMLTextAreaElement` (`packages/react/src/panels.tsx:711`), so only text fields become `retained`.
The focused canvas text field and the focused inspector title textarea do survive, and their tests
pass.

This violates hard rule 7 for built-in inputs other than textareas. The report's claim that
"Built-in inputs retain the last rendered field" is too broad. Suggested fix: track focus for all
built-in inputs (for example, add a data attribute to every inspector input and retain the
node/field), then show the retained value read-only with the "Deleted" copy action, and add a test
for a scalar prop.

### TASK48-02 — Low — The text-input `isDeleted` write guards are not covered by the shipped tests

**Reproduction.** Mutating `packages/react/src/text-input.ts:177` to remove
`options.isDeleted?.()` from `flush` survives `packages/react/src/drafts.test.tsx`; the suite still
passes 11/11. The guard is what stops a 500 ms idle flush that was scheduled before a remote delete
from writing to the now-deleted binding. An independent probe using fake timers types, deletes the
object, and advances the idle timer inside the same `act` block; it passes on the current code and
fails under that mutant. The shipped deletion case does not schedule/advance an idle flush, and it
does not simulate composition end/input after deletion. This is a test gap, not a current behaviour
failure; add the fake-timer deletion case and a composition-end case.

### TASK48-03 — Low — `PendingStore.isolate` still declares an unused `now`

Both `PendingStore` interfaces keep `isolate(scope, draft, now)`, but the memory store ignores the
third argument and the IndexedDB store now reads `draft.isolatedAt` and ignores `now`
(`packages/shared-client/src/pending-store.ts:30`, `packages/local/src/pending-store.ts:35`). The
persisted value is correct today because the shared adapter passes `draft.isolatedAt`; the unused
parameter is a second source of truth for a future store implementation. Remove it or use it
explicitly.

## Invariant coverage

| Invariant                                                       | Evidence                                                                                                                                                                                                  | Can it fail?                                                                                                                        |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Create new never resubmits `Draft.ops` or reuses the deleted id | Shipped `newest draft first...` asserts one `node.add` with the fresh id and the draft text; independent probe uses a draft whose `ops` is `node.remove card` and asserts no `card` id and no remove op.  | Yes. A mutant that submits `banner.ops` fails both; a fresh id is required.                                                         |
| Copy writes exactly the draft text                              | Shipped test copies `"Copy me\n verbatim "`. Independent probe copies the second of two tricky strings (`\r\n`, NBSP, tabs) and asserts exact arguments.                                                  | Yes. Trimming in `CopyDraftText` fails the shipped test (`expected ... 'Copy me\n verbatim '`).                                     |
| Viewer/commenter never see Create new                           | Shipped `C-05: a viewer/commenter can review drafts without creating objects` checks Copy exists and Create new is absent with no submission.                                                             | Yes. Unconditionally passing `create` fails both cases.                                                                             |
| Remote delete never remounts a focused input mid-composition    | Independent probe starts a composition, types, deletes the scene, then ends composition; the same DOM node stays focused, read-only, and holds the local composition; no `replace` or submit occurs.      | Yes for remount: changing the `FieldEditor` key on `deleted` fails the shipped hard-rule-7 test. The flush guard needs TASK48-02.   |
| Restore produces drafts and resends nothing                     | Shipped `R-18: reopened old-epoch pending text...` and the browser restore case; latter asserts `resentDrafts` empty and `accepted` zero.                                                                 | Yes. Making `observe` skip isolation fails the unit case (`expected [] to match object [...]`).                                     |
| `isolatedAt` survives reload; newest first, id ties             | Shipped `TASK48-C01` (memory store), `TR-46 failure 2` (IndexedDB round trip); independent probe uses the real IndexedDB pending store, closes and reopens, and checks `alpha, zeta, old`.                | Yes. Reversing the comparator fails shipped C01 and the reload probe; dropping `isolatedAt` on load fails the store test and probe. |
| Two providers stay independent                                  | Shipped `marks and dismissals are isolated per view` uses two sessions; each sees only its own mark/banner/drafts.                                                                                        | Yes. The fixture's separate ports and listener counts are checked.                                                                  |
| Subscriptions clean up                                          | Shipped test asserts both providers' listener sets are empty after unmount.                                                                                                                               | Yes. Missing `useDrafts` cleanup leaves listeners.                                                                                  |
| Banner three-part copy with code after the sentence             | Shipped test matches the sentence for `RULE_VIOLATION`, `STALE_EPOCH`, `DELETED` and asserts the code is after "keep your work."; independent probe checks `PERMISSION_DENIED` and the exact three parts. | Yes. Moving the code before the sentence or dropping a part fails the regex.                                                        |
| Colour never the only signal                                    | Shipped and probe check the mark's text reason (`Lane is closed`, `Your access changed`) plus its outline; banner is `role="alert"` with text; deleted inputs name "Deleted".                             | Yes for text reason and alert; the outline alone would not be enough.                                                               |
| 44 px phone targets and axe scan                                | Browser fixture measures banner and sheet buttons at 390 × 844 and runs axe over `[data-blanco-drafts]`.                                                                                                  | Yes. Setting `actionStyle` to 20 px fails the browser case (`Received 26.296875`).                                                  |
| Affected object mark                                            | Shipped `marks...` finds `[data-blanco-rejected="card"]` with the reason text and outline; edge bounds are covered by the implementation.                                                                 | Yes for node marks.                                                                                                                 |
| Deleted text field retention (canvas and inspector)             | Shipped hard-rule-7 and phone/desktop inspector-title cases; same DOM node, focus, read-only, Copy.                                                                                                       | Yes. Key remount fails it.                                                                                                          |
| Deleted scalar property retention (finding TASK48-01)           | Independent probe: the focused `count` property input disappears after remote deletion.                                                                                                                   | **Fails on the current code.**                                                                                                      |

## Mutants

Each mutation ran in the scratch copy outside the repository and was restored afterwards.

| Change                                      | Test                                               | Result                                                                                 |
| ------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Trim the copied text                        | shipped `newest draft first...` + Copy probe       | **Killed.** Clipboard argument loses the leading/trailing text.                        |
| Always pass `create` to rows                | shipped viewer/commenter cases                     | **Killed.** Create new appears for both roles.                                         |
| Sort drafts oldest first                    | shipped `TASK48-C01` + IndexedDB reload probe      | **Killed.** Orders `old, zeta, alpha`.                                                 |
| Set `isolatedAt: 0` while loading txnDrafts | shipped `TR-46 failure 2` + reload probe           | **Killed.** Stored/reloaded timestamp is lost.                                         |
| Remount the field editor on deletion        | shipped hard-rule-7 case + composition probe       | **Killed.** The input element identity changes.                                        |
| Submit `banner.ops` from Create new         | shipped `newest draft first...` + Create-new probe | **Killed.** `node.remove card` is submitted instead.                                   |
| Skip isolation on epoch change              | shipped `R-18: reopened old-epoch...`              | **Killed.** No draft is produced.                                                      |
| Shrink action targets to 20 px              | browser drafts case                                | **Killed.** Height/width below 44 px.                                                  |
| Remove `isDeleted` from `text-input.flush`  | shipped `drafts.test.tsx`                          | **Survives the shipped suite.** The independent fake-timer probe kills it (TASK48-02). |

## Rule violations

None found in the changed files. The work stays inside `packages/react/src`, `packages/local/src`,
`packages/shared-client/src`, `packages/session/src/contracts.ts` and `apps/demo/e2e/drafts*`; there
is no module-level mutable UI state, object IDs are stable, and the added subscriptions return their
cleanups. TASK48-C01's contract additions are used as written; C02 and C03 are honoured.

## Not verified

- Physical devices, hardware touch, real IME and mobile clipboard permission prompts.
- Custom presentation panels: they own their input lifetime; the retained-input guarantee is only
  verified for the built-in canvas, desktop inspector and phone sheet.
- Axe is run on the phone banner and drafts sheet only; the desktop panel and canvas rejected marks
  are not axe-scanned.
- The full repository suite under CPU load; this verification ran the scoped packages and the
  drafts browser fixture.

## Re-verify

**Overall: pass.** All three findings are fixed and the original probes pass. Each fix was reverted in
the scratch copy `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t48-reverify.xOi0DL`
(outside the repository) to confirm the new test coverage is load-bearing. No regression was found.

| Finding                                          | Verdict                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Evidence |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| TASK48-01 focused scalar/pose inputs             | **Fixed.** The inspector now tracks `HTMLInputElement` focus with `data-blanco-inspector-field`, retains the node/field, marks the control read-only, describes it with **Deleted**, offers **Copy**, and guards the blur writes with a live-scene check. The original probe now passes on desktop; the new parameterized `drafts.test.tsx` cases pass for `count` on phone and desktop, and for `X`, `Y`, `W`, `H` and `Rotation`. Reverting the input-focus branch (leaving only `HTMLTextAreaElement`) fails all seven scalar/pose cases and the original probe. |
| TASK48-02 pending idle flush and composition end | **Fixed.** The new `drafts.test.tsx` cases type, delete and advance the 500 ms timer, or end composition, before React detaches the native listener; both assert zero writes and a preserved value. The original fake-timer probe passes. Removing the `isDeleted` guard from `flush` fails `pending idle flush` (`replace` called once); removing it from the composition-end handler fails `pending composition end` (same assertion).                                                                                                                            |
| TASK48-03 unused `isolate(..., now)`             | **Fixed.** Both `PendingStore`/`IndexedDbPendingStore` contracts, the shared-adapter caller and the local pending-store tests now use `isolate(scope, draft)`; `Draft.isolatedAt` remains the timestamp. Reverting the signatures to three arguments fails typecheck with `TS2554: Expected 3 arguments, but got 2` at the updated pending-store tests and `shared-adapter.ts:565`.                                                                                                                                                                                 |

### Re-verification checks

| Command                                                                                               | Result                             |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Original probes (`zz-probe-drafts`, `zz-probe-inspector-prop`, `zz-probe-reload`) in the scratch copy | 3 files, 7 tests passed            |
| `npx vitest run packages/react/src packages/local/src packages/shared-client/src`                     | 17 files, 220 tests passed         |
| `npm run e2e -w @blanco/demo -- e2e/drafts.test.ts --timeout=15000` (`lsof -i :4173` free first)      | 3 passed (2.9 s), Chromium         |
| `npm run check`                                                                                       | exit 0; 88 files, 963 tests passed |

The browser fixture still covers the rejected-edit reload/copy/discard, remote deletion with the
focused phone input, restore without retransmission, 44 px targets and the axe scan. The original
limitations remain: physical devices, hardware IME/touch, mobile clipboard permission prompts and
custom presentation panels are not verified. Only this report section was added.
