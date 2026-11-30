# TASK-43 re-verification: RV43-01 to RV43-06

## Verdict

**Fail.** RV43-01 through RV43-04 pass, and the specific Sticky/Shapes/Undo probes named by the
previous verifier now pass. The rework does not yet satisfy the following parts of the coordinator's ruling:

- RV43-05 remains in the phone render path. The Arrange menu calls `editor.availability` for Align
  and Group on every render, and the multiple-selection memo calls Duplicate and Delete once per
  render because its `ids` dependency is a fresh array.
- RV43-06 remains for the Arrange controls. Align left and Group are disabled without a `title` or
  `aria-describedby`, although the editor has a reason for each.
- A selection change, which is a view change, still clears the whole availability cache and
  notifies even when no cached entry read selection. It should clear only entries whose recorded
  fields include selection, and notify only if such an entry was cleared.

Verified worktree: `/Users/julianshen/prj/blanco-t43`, branch `task-43-pan-availability`, commit
`7e0cb85`. The snapshot copy used for tests and mutations was
`/tmp/blanco-t43-reverify.jeR28z`. Neither checkout was written; only this report was added. The
reviewed source files matched the worktree by SHA-256 at 01:20 CST on 2026-11-30.

## Done-check output

| Command                                                                                                          | Observed output                           |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `npx vitest run packages/editor/src packages/react/src`                                                          | 14 files passed, 130 tests passed         |
| `npx vitest run ... -t "TASK-43\|RV43"` (editor history, phone, chrome cases)                                    | 7 passed, 13 skipped                      |
| `npm run typecheck -w @blanco/editor -w @blanco/react`                                                           | both projects exited 0                    |
| `npx eslint packages/editor/src packages/react/src --max-warnings 0`                                             | exit 0, no output                         |
| `npx prettier --check packages/editor packages/react`                                                            | all matched files use Prettier code style |
| `npx playwright test -c tools/perf/playwright.config.ts pan.perf.ts` with `lsof -i :4273` checked before binding | 1 passed (5.1m)                           |

### Performance

The port check was free immediately before the run. The host was busy (load 31.00 / 21.23 / 13.60
at the start, 10.78 / 14.50 / 12.83 at the end), so these numbers are a noisy observation, not a
clean regression verdict.

| Viewport                  | p50  | p95  | Per-run p95                  |
| ------------------------- | ---- | ---- | ---------------------------- |
| Desktop 1440 × 900        | 16.7 | 33.3 | 33.4, 33.3, 33.3, 33.3, 33.4 |
| Phone proxy 390 × 844, 4× | 50.0 | 83.3 | 83.3, 66.8, 99.9, 66.7, 83.2 |

The desktop target (≤ 20 ms) and phone target (≤ 33 ms) are not met. The phone result matches the
previous candidate's 83.3 ms rather than the rework report's 66.7 ms; the different host load likely
dominates this run.

## Invariant coverage

| Invariant                                                             | Test or evidence                                                                                                                                                                                                                                                                  | Can it fail?                                                                                                                                                 |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| RV43-01: More menu updates on history/viewport without a scene render | `RV43-01, RV43-05, RV43-06…` opens More with Undo/Fit disabled, changes the history target and viewport, and asserts both become enabled. The named stale-state reproduction passes; render-time preflight is a separate RV43-05 issue.                                           | Yes. Freezing the availability version makes Undo stay disabled, and the shipped test fails (`expected true to be false`).                                   |
| RV43-02: focus, following and Previous view inputs notify             | `RV43-02: focus, following, and core.view.previous presence notify on relevant transitions` drives focus, following, first/second pan, Previous view, and opening/closed status.                                                                                                  | Yes. Removing the `focus` invalidation leaves notifications at 0 instead of 1.                                                                               |
| RV43-03: per-evaluation view deps and unregister cleanup              | `TASK-43: camera-only setView…` and `RV43-03 & RV43-04…` cover zoom-only and translate-only readers, unregistration, and the no-notification pan afterwards.                                                                                                                      | Yes. Replacing the view invalidation with `invalidateAllAvailability` makes a camera-only pan notify once instead of zero.                                   |
| RV43-04: live command register/unregister notifies                    | `RV43-03 & RV43-04…` registers a command from the retained registry and observes the live registration and cleanup notifications.                                                                                                                                                 | Yes. Removing `onChange` from `registerCommand` leaves the count at 0 instead of 1.                                                                          |
| RV43-05: toolbars do not preflight in render                          | The named phone Sticky (`<= 1` per selection) and desktop Shapes Sticky/action cases pass. Independent probe: phone Arrange menu calls Align and Group once each in render, and the multiple selection calls Duplicate and Delete once each on the same render.                   | Yes. The independent probe fails on the current worktree (`alignCalls 1`, `groupCalls 1`, `duplicateCalls 1`, `deleteCalls 1`).                              |
| RV43-06: disabled phone write controls carry the reason               | The shipped phone test checks Undo's `title` and `aria-describedby`. Independent probe opens the Arrange menu with two locked cards: Align left and Group are disabled, but both have `title: ""` and `aria-describedby: null`.                                                   | Yes. The independent probe fails the reason assertions; the editor's reasons are "Locked objects: a, b".                                                     |
| Ruling: selection is a view change and clears only selection readers  | Independent editor probe caches a zoom-only command, subscribes, and changes selection. Current result: one notification and the zoom-only command is evaluated a second time (`zoomCalls 1 → 2`); the correct result is zero of either because the entry did not read selection. | Yes. The probe fails at `expected 1 to be 0`; the code takes the `invalidateAllAvailability()` branch for any selection change.                              |
| Ruling: non-view changes clear and notify                             | Session/scene/status/history/registration paths call `invalidateAllAvailability`; the tests for scene, status and history pass.                                                                                                                                                   | Yes. The registration mutant and the shipped history/status tests cover the notification path.                                                               |
| Ruling: unregistering drops entries                                   | `RV43-03 & RV43-04` unregisters the translate reader, then pans and expects no notification. `onRegistryChange(removedCommandId)` deletes the command cache.                                                                                                                      | Yes. The live registry mutant and the pan-after-unregister expectation cover it.                                                                             |
| Ruling: cache is per `(commandId, input key)`                         | `availabilityCache: Map<commandId, Map<canonicalInputKey, entry>>`; the zoom-only and translate-only probes use distinct command/input entries.                                                                                                                                   | Yes. The per-evaluation deps mutant changes the camera-only behavior.                                                                                        |
| Ruling: each evaluation records exactly the fields it read            | `recordingContext` records cameraZoom/cameraTranslate/viewport/selection/groupPath/tool/focus/following; `hasPreviousCamera` records previousCamera.                                                                                                                              | Yes, for the tested fields. The selection invalidation bypasses the recorded selection dependency by clearing all entries instead of only selection readers. |
| Event/notification cleanup                                            | `notifyAvailability` coalesces into one microtask; subscriptions in `createEditor` and the React version hook return cleanups.                                                                                                                                                    | Yes. The phone version-freeze mutant and the editor notification tests exercise the subscription path.                                                       |

## Mutants

Each mutant ran in a separate copy outside both checkouts.

| Change                                                     | Test                                   | Result                                                      |
| ---------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------- |
| Remove the `focus` dependency from `setView`               | `RV43-02`                              | **Killed.** Notifications stay 0, expected 1.               |
| Make every view patch call `invalidateAllAvailability`     | `TASK-43: camera-only setView…`        | **Killed.** A pure pan notifies once, expected 0.           |
| Remove `onChange` from `registerCommand`                   | `RV43-03 & RV43-04`                    | **Killed.** Live registration notifies 0 times, expected 1. |
| Freeze `useAvailabilityVersion`'s `getSnapshot` to 0       | `RV43-01, RV43-05, RV43-06` phone case | **Killed.** Undo stays disabled after the history update.   |
| Remove `title`/`aria-describedby` from `PhoneActionButton` | `RV43-01, RV43-05, RV43-06` phone case | **Killed.** The disabled Undo title is empty.               |

No mutant survived.

## Defects

### RV43-05 — Medium — Toolbars still preflight in render

**Reproduction.** In the temporary React probe, open the phone More menu, choose Select multiple,
select two locked cards, and click Arrange. Spy on `editor.availability` before the click. The
render that opens the Arrange menu calls:

- `core.arrange.align` once for Align left;
- `core.group.create` once for Group;
- `core.node.duplicate` once and `core.node.delete` once because the multiple-selection memo's
  `ids` dependency is a freshly filtered array on every render.

The named Sticky and desktop Shapes probes pass, but the same defect class remains in these phone
render paths. The memoized snapshot calls in `PhoneTools`, `Menu` and the desktop toolbar also run
inside `useMemo` during render; if “never preflight in render” is literal, those calls remain as
well, although they are cache reads keyed on the availability version.

**Suggested fix.** Compute the displayed availability in the availability subscription or in an
input-change path into a stored snapshot; render should read that snapshot. At minimum, replace the
direct Arrange calls with `PhoneActionButton`-style state, and make `multipleAvailability` depend on
a stable key (`ids.join("\u0000")` or a memoized ids array) rather than the fresh array.

### RV43-06 — Medium — Arrange write controls are disabled without a reason

**Reproduction.** Two locked cards, phone multiple mode, Arrange menu open. Align left and Group are
disabled; `align.title === ""`, `align.getAttribute("aria-describedby") === null`, and the same for
Group. The editor's availability reason is “Locked objects: a, b”. The top-level Undo/Redo/Fit,
Duplicate/Delete and insert actions use `PhoneActionButton` and carry their reasons; the Arrange
buttons are still plain `<button>` elements.

**Suggested fix.** Render Align and Group with `PhoneActionButton` and the availability reason for
their cached input, and add the same treatment to the Arrange entry point if a disabled entry point
is kept.

### RULING-01 — Medium — Selection clears the entire cache and notifies unconditionally

**Reproduction.** Register a command whose availability reads only `context.view.camera.zoom`.
Prime it, subscribe, then select an object without changing the camera. The current code takes the
selection branch of `setView` and calls `invalidateAllAvailability()`: the subscriber receives one
notification and the zoom-only command is evaluated again (`zoomCalls 1 → 2`). A view change should
clear only entries whose recorded dependencies include `selection`; this entry's deps are
`cameraZoom`, so it should stay cached and no notification should fire.

**Suggested fix.** In `setView`, replace the unconditional `invalidateAllAvailability()` for a
selection change with `invalidateViewDeps(["selection"])`. Keep `invalidateAllAvailability()` for
non-view inputs (session, status, history, registry). The stock `TASK-43` selection test currently
expects a notification without priming a selection reader; it should prime a command that records
`selection` and then assert both the notification and the selective clear.

## Rule violations

No file-scope or dependency violation found in `7e0cb85`.

- The change is confined to `packages/editor/src` and `packages/react/src` plus their tests and the
  report; no contracts, package manifests or lockfile changed.
- No module-level mutable state: the availability cache, active dependency set, previous camera,
  version refs and view listeners are per editor or per component. The editor remains free of DOM,
  Konva, Yjs and Node APIs.
- Stable object IDs are used; no array index is treated as an identity.
- The subscription and registry cleanups remain in place; the editor does not modify the session.

The RV43-05, RV43-06 and RULING-01 items are behavioral/requirement defects, not file-scope
violations.

## Not checked

- Physical-device gesture, touch, IME and screen-reader announcements; this run is Chromium/jsdom.
- The demo Playwright suites were not re-run in this verification; the worktree branch predates parts
  of the main checkout's accessibility work, and the TASK-43 scope is the editor/React unit surface.
- The strictest reading of “toolbars never preflight in render” for the memoized Sticky/More/desktop
  snapshot calls. The shipped tests bound them to one per notification; the direct Arrange and
  multiple-selection calls are the unambiguous repeated cases.
- The interaction between a toolbar render and a command whose availability function mutates the
  editor (for example by calling `setView`); the implementation assumes advisory availability is
  pure.
- The full 15-second handshake and receipt watchdog budgets on a real network; only the local perf
  harness ran.
- The worktree was a clean commit; the reviewed source hashes matched at 01:20 CST on 2026-11-30.

## Re-verify 2

**Verdict: RV43-05 fixed, RV43-06 fixed.** No regression found in the scoped editor/React surface.
This worktree did not contain this report, so it was created from the main checkout's copy and this
section appended. Verified `7391b11` on `task-43-pan-availability` with a clean worktree. Independent
probes were written only in the scratch copy
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t43-reverify2.Xtnmzo`; no repository code or
test was edited.

### RV43-05 — Fixed

Toolbar availability no longer runs in render. `useAvailabilitySnapshot`
(`packages/react/src/availability.ts:5`) hydrates in `useLayoutEffect` and refreshes from
`editor.subscribeAvailability`; `readPhoneAvailability` (`packages/react/src/phone-toolbar.tsx:73`)
reads the current selection inside that subscription; the multiple-selection ids are memoized at
`packages/react/src/phone-toolbar.tsx:476`. Opening or closing Arrange performs no preflight for
Duplicate, Delete, Align or Group.

| Check                     | Evidence                                                                                                                                                                                                                                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Independent probe         | With two locked cards selected in phone multiple mode, clicking Arrange and then Back records zero `editor.availability` calls for `core.node.duplicate`, `core.node.delete`, `core.arrange.align` and `core.group.create`.                                      |
| Reproduction at `7e0cb85` | Restoring the parent `board-chrome.tsx`/`phone-toolbar.tsx` and removing `availability.ts` in the scratch copy makes the same probe fail: opening Arrange records `core.node.duplicate`, `core.node.delete`, `core.arrange.align` and `core.group.create` calls. |
| Scoped suite              | `npx vitest run packages/editor/src packages/react/src`: 14 files, 132 tests passed.                                                                                                                                                                             |

The stored `readPhoneAvailability` evaluates all five selection commands on each availability
notification, outside render; the ruling permits that.

### RV43-06 — Fixed

Arrange uses `PhoneActionButton`. The disabled entry states "Select at least two objects"
(`packages/react/src/phone-toolbar.tsx:518`), and Align left and Group expose the editor's reason via
`title` and `aria-describedby` (`packages/react/src/phone-toolbar.tsx:303` and `:311`).

| Check                     | Evidence                                                                                                                                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Independent probe         | Before selection the Arrange entry is disabled with `title` "Select at least two objects". With two locked cards selected, Align left and Group are disabled and both carry `title` and a resolving `aria-describedby` of "Locked objects: a, b". |
| Reproduction at `7e0cb85` | In the scratch copy the same probe fails: the disabled entry's `title` is empty, and skipping that assertion shows Align left's `title` is empty (`expected '' to be 'Locked objects: a, b'`).                                                    |
| Typecheck / lint          | `npm run typecheck -w @blanco/editor -w @blanco/react` exited 0; `npx eslint packages/editor/src packages/react/src --max-warnings 0` exited 0.                                                                                                   |

### Commands

| Command                                                              | Result                             |
| -------------------------------------------------------------------- | ---------------------------------- |
| `npx vitest run packages/editor/src packages/react/src`              | 14 files passed, 132 tests passed  |
| `npm run typecheck -w @blanco/editor -w @blanco/react`               | both projects exited 0             |
| `npx eslint packages/editor/src packages/react/src --max-warnings 0` | exit 0, no diagnostics             |
| Independent probe in scratch (fixed `7391b11`)                       | 2 passed                           |
| Independent probe in scratch (parent `7e0cb85`)                      | 2 failed (the reproductions above) |

RULING-01 from the previous report was not part of this request and was not re-checked; `7391b11`
does not touch `packages/editor/src`. Physical devices, touch, IME and screen readers were not
verified.
