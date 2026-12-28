# TASK-194 · Update navigation and server test cleanup

**Observed.** I measured the original app at `e82c55b` in Chromium before editing the worktree. Item 1 is `6df0279` and item 2 is `85fab95`. Logs and probe scripts are in `/tmp/blanco-task194-evidence/`.

## Item 1 · What the original app lost

**Observed.** Update lost an unfinished rename and a sticky whose local write had not finished. Both edits were made on the destination page. I registered a waiting service worker and held the save path open with a pending upload marker outside the changing page. The delayed-write case instead held delivery of `SKIP_WAITING` after the start page save and used the demo's write gate on the destination. I logged the document identity, root, exposed messages, save state and board contents in `baseline.log` using `measure.mjs`.

| Observed navigation                 | Destination accepted an edit?                              | Update reloaded? | Observed after reload                  |
| ----------------------------------- | ---------------------------------------------------------- | ---------------- | -------------------------------------- |
| Local board → start                 | Yes, saved rename                                          | Yes              | New name retained                      |
| Local board → start                 | Yes, typed rename without Save name                        | Yes              | Draft lost, original title remained    |
| Start → local board                 | Yes, sticky with text                                      | Yes              | Same node and text after Saved locally |
| Local board → different local board | Yes, sticky with text                                      | Yes              | Same node and text after Saved locally |
| Start → local board, delayed write  | Yes, sticky and text visible in the snapshot while Saving… | Yes              | Sticky lost, zero nodes                |
| Shared board → board hash           | No, same room stayed inert                                 | Yes              | Same room, no edit to recover          |
| Shared URL → start URL              | Yes, saved rename                                          | No, new document | Name retained on manual reload         |
| Start URL → shared URL              | Yes, synced sticky                                         | No, new document | Sticky retained on manual reload       |

**Observed.** A shared room ignores local board hashes. Navigating to or from its query URL replaced the document and its coordinator. To exercise a shared board appearing under the same Update, I added an e2e-mode route that mounts the real shared room under the start page's provider. Before the fix it accepted a sticky, reached Synced and reloaded automatically. The outline still contained the text (`shared-fixture-red.log`).

**Inferred scope.** The busy period belongs to the surviving Update coordinator. An independent document opened by the browser has no such Update. The fixture exercises a late shared mount without changing normal shared routing.

## Item 1 · Change and regression checks

**Observed in review.** The old provider froze a single list of roots and looked up the save callback after the upload wait. The provider now captures the original callback or session before waiting. If a pending upload's board disappears, it refuses with the existing save error. Local preparation still waits for the original worker and metadata write. The reload coordinator, deadline, public interfaces, packages and service worker are unchanged.

**Observed in review.** While busy, the provider checks mounted roots in the layout effect and uses its existing observer for late mounts. It tracks only roots it made inert and releases those on abort. Cleanup disconnects observers and removes listeners. A single live node changes presentation between the start strip and the outside board announcement. The board's visual copy is inside the inert root. I checked the idle path, ownership of pre-existing inert roots, the original save target, refusal and the alert handoff.

**Observed red.** The two new unit cases failed before the fix on the replacement root and the missing refusal. Both runs had 2 failures and 28 passes. The second run waited for the specific error text. jsdom reported an attempted navigation (`unit-red.log`, `unit-red2.log`). Both R8-K browser cases failed on the missing inert attribute after Back to start and after opening a shared board from start (`browser-red.log`).

**Observed during development.** The first fixed unit run passed 30 tests. I split the insertion case to check both a removed upload owner and a completed wait using the original save. All 31 passed, including D-03 (`unit-final.log`). Focused lint first found three void arrow returns and an unsafe navigation timing return. I used block bodies and a typed navigation check. Demo lint and typechecking passed. The first fixed browser run passed Back and failed on a strict alert locator that also matched the inert visual copy (`browser-green.log`). Using the suite's exposed-alert filter, both passed with the original live node still connected, pointer and keyboard activation blocked, connected focus and usable controls after automatic reload (`browser-focused.log`).

**Observed after the gate.** On `85fab95`, I repeated local board → start, start → local board, local board → different local board, the delayed-write case and the shared hash change (`post-fix.mjs`, `post-fix.log`). In all five runs the destination was inert with one exposed saving message. A pointer click, attempted focus, Enter and typing opened no editor. The rename draft and delayed sticky could no longer be created. Each Update reloaded after release and the resulting root was usable.

## Item 2 · Server test folders

**Observed in review.** All 12 recursive removals now await `removeFixtureDirectory` with the same directory arguments. Crash has five calls, submit three, recovery two, text and server one each. The helper uses #96's `recursive: true`, `force: true`, `maxRetries: 3` and `retryDelay: 50` and propagates errors. No server production file or demo import was added to this change. Focused server lint passed.

**Observed placement.** `test-support.test.ts` registers tests. Importing `test-support.ts` also initializes a Vitest PostgreSQL fixture, so the first standalone probes failed outside a Vitest worker (`delete-helper.log`, `delete-locked.log`). I isolated the helper in `apps/server/src/testing/remove-fixture-directory.ts` to avoid both side effects.

**Observed race.** Two watcher probes missed the write (`delete-red.log`, `delete-old-confirmed.log`). Another produced `ENOTEMPTY` before the child count visibly fell (`delete-old.log`). For the direct comparison, `delete.mjs` waited for the contents of a 4,096-file child folder to decrease during removal and planted one late `.DS_Store` in its parent. The old options rejected with `ENOTEMPTY` and only that file remained (`delete-old-during.log`). The helper resolved with the parent gone (`delete-green.log`). A non-writable child folder still caused `EACCES` and remained on disk until probe cleanup (`delete-denied.log`).

## Initial verification

**Observed.** The following logs each start with `85fab9582e43004364be8ab91fdba374f6d92f4b`. The gate ran on the clean committed tree in order, with no overlap. Each browser suite used one worker, zero retries and a free port 4173. Offline also checked 4174. The earlier focused Playwright commands explicitly set retries to zero. The gate used the default of zero.

| Log           | Observed result                                                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check.log`   | `npm run check` passed formatting, lint, typechecking and 1,957 tests across 204 files with `NODE_OPTIONS=--max-old-space-size=6144` and `VITEST_MAX_WORKERS=2` |
| `default.log` | 663/663 passed                                                                                                                                                  |
| `shared.log`  | 41/41 passed                                                                                                                                                    |
| `offline.log` | 45/45 passed, including both R8-K cases, D-03 and all three shared Rack R7-C cases                                                                              |

**Observed diagnostics.** `npm ci` succeeded and reported seven dependency vulnerabilities (`install.log`). Vitest printed “Checkpoint verification failed” and “Checkpoint write failed” during the passing server tests. No gate command failed. The next commit, `893cf7b`, contained only the initial report.

**Observed coverage limits.** Physical phones, real IME and screen readers were not verified.

## Review round 2

**Observed scope.** I started from `893cf7b`. Evidence for this round is in `/tmp/blanco-task194-evidence/round2/`. The only application change is in the existing layout effect in `apps/demo/src/offline-status.tsx`. No copy, package or service worker changed.

### Share and Update

**Observed.** I expected the Share tests to pass without an application change. Both did (`share-green2.log`, tests committed in `27e1f00`). On a real shared board, the native Share dialog was a descendant of `.blanco-root` and matched `:modal`. Clicking Board actions through it did not open the menu. Tab and an attempt to focus Board actions left focus in Share. With the save held by the pending upload marker, a pointer click and a focus attempt followed by Enter could not open Share. After release and reload the board reached Synced and Share opened.

**Observed shortcut behavior.** I tried both Ctrl+K and Cmd+K at both widths (`share-probe.log`). At 1280 px, opening the command palette dismissed Share. Typing “update” and pressing Enter then started Update with Share already gone. At 390 px, the palette mounted behind the modal. Its input stayed empty, focus stayed on Close and Enter closed Share without starting Update. In both browser tests, the enabled Update option worked after Share closed. I observed no overlap between an open Share dialog and a busy Update.

**Observed test development.** The first test incorrectly expected no palette to mount (`share-baseline.log`). The next desktop case passed, but the phone-width role query missed the focused Close button while the palette was mounted (`share-green.log`). I included hidden elements in the focus check and verified where the keystrokes went. Temporarily deleting `page.inert = true` made both cases fail on an actual open Share dialog after a pointer click during saving (`share-mutant.log`, expected zero dialogs, received one). I restored the file before the remaining work.

**Inferred.** A shortcut reaching the board does not by itself allow Update to run with Share still open. The board's panel handling dismisses Share on desktop, and native modality keeps the phone-width palette from accepting input while Share is open. The keyboard registry provides a palette shortcut and the offline entry has no direct Update shortcut.

### Reused alert and late roots

**Observed.** Before the fix, batching a rejected save with the board-to-start render reused the same alert but exposed zero refusal alerts (`unit-red.log`, 1 failed and 31 passed). The board handoff had put `inert` on the node. Commit `37b0606` removes that attribute on the start alert in the layout effect. The regression checks for exactly one exposed refusal and exactly one exposed “Saving before reload…” on the following Update. Clearing a late root's inert attribute while busy also triggered re-freezing. Temporarily ignoring inert attribute mutations made that assertion fail (`observer-mutant.log`).

### Local and shared navigation

**Observed.** The local test in `8c7e30d` creates a blank board on the normal route, goes Back, starts Update and goes Forward with the save held. With the provider from `e82c55b`, the local root lacked `inert` (`local-red.log`). With the fix, the board rejected pointer and keyboard edits, retained one exposed saving message and stayed empty. Releasing the hold reloaded the same local board and removed the block. The separate start-to-shared test uses an **e2e-only route** to keep the same coordinator. The Share dialog cases use the ordinary shared URL.

**Observed focused checks.** All five R8-K browser cases passed (`browser-green.log`). Focused lint first flagged a numeric interpolation and an async test callback without an await (`lint.log`). After correcting both, focused lint and all 32 offline-status unit tests passed (`lint-final.log`, `unit-final.log`).

### Round 2 gate

**Observed.** All four logs in `round2/` begin with `8c7e30d37e6bcf05f612a2428b67c968fd1f512c` and end with exit code zero. The tree was clean. The commands ran in the order below without overlap. The browser suites used one worker and zero retries. Port 4173 was free before each suite and 4174 was also free before offline.

| Log           | Observed result                                                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `check.log`   | `npm run check` passed formatting, lint, typechecking and 1,958 tests in 204 files with the CI heap setting and two Vitest workers |
| `default.log` | 663/663 passed                                                                                                                     |
| `shared.log`  | 41/41 passed                                                                                                                       |
| `offline.log` | 48/48 passed, including both Share widths and all three R8-K navigation cases                                                      |

**Observed limits.** The same two checkpoint diagnostics appeared during the passing unit suite. Only this report changed after the gate. Physical phones, real IME and screen readers were not verified.
