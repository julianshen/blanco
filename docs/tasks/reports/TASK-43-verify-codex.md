# TASK-43 independent verification

## Verdict

**Fail.** The plain-pan optimization works in the tested phone layout. The editor can miss changes to availability inputs, retain a camera dependency after its command is removed, and miss live registration changes. The phone toolbar leaves some displayed command states stale and still recomputes availability from React's snapshot reads and render path. Viewer and lease loss prevent the tested writes, but the remaining disabled phone controls lack reasons.

Reviewed `task-43-pan-availability` at `5ca40d0` in `/Users/julianshen/prj/blanco-t43`. Independent tests, mutations, and performance runs use temporary copies. The parent comparison uses `a431f36`.

## Done-check output

| Command                                                              | Result                                     |
| -------------------------------------------------------------------- | ------------------------------------------ |
| `npx vitest run packages/editor/src packages/react/src`              | 14 files, 126 tests passed.                |
| `npm run typecheck -w @blanco/editor -w @blanco/react`               | Both projects passed.                      |
| `npx eslint packages/editor/src packages/react/src --max-warnings 0` | Exit 0, no output.                         |
| `npx prettier --check packages/editor packages/react`                | All matched files use Prettier code style. |

The supplementary probes returned 6 passing and 12 failing cases on the candidate, and 8 passing and 10 failing cases on the parent. The baseline difference includes the candidate's successful per-editor pan suppression and its three new missing-notification cases. The reproduction files are available locally as [editor probes](/tmp/blanco-t43-probe.pCvuRw/packages/editor/src/task43-probe.test.ts) and [React probes](/tmp/blanco-t43-probe.pCvuRw/packages/react/src/task43-probe.test.tsx).

### Performance

Ran `npx playwright test -c tools/perf/playwright.config.ts pan.perf.ts` with Chromium 159.0.8154.6. The full harness uses a 10,000-object board, five 30-second runs per viewport. Both launches checked `lsof -i :4273` immediately before binding, and the parent was scheduled after the candidate server exited. The first sandboxed attempt failed to bind the loopback port with `EPERM`. The approved run used a temporary copy and left both checkouts untouched.

| Commit              | Desktop p95, 1440 × 900, 1× | Phone p95, 390 × 844, 4× |
| ------------------- | --------------------------: | -----------------------: |
| Parent `a431f36`    |                    33.50 ms |                100.00 ms |
| Candidate `5ca40d0` |                    50.00 ms |                 83.30 ms |

Each harness run passed and completed in 5.1 min. Its five desktop p95 values were 33.40, 33.40, 50.00, 50.00 and 50.00 ms. Its five phone p95 values were 83.40, 66.70, 66.80, 83.40 and 83.30 ms. The matching parent phone p95 values were 100.10, 116.60, 100.00, 100.00 and 100.00 ms. The candidate improved aggregate phone p95 by 16.70 ms and remains above the 33 ms target. These runs did not reproduce a desktop improvement. The candidate was measured first, with brief independent checks running during its desktop segment, so the desktop difference is an observation from this run rather than an isolated regression finding. [Parent phone JSON](/tmp/blanco-t43-base.vjea6S/tools/perf/results/pan-phone.json) · [Candidate phone JSON](/tmp/blanco-t43-review.8h975z/tools/perf/results/pan-phone.json)

## Invariant coverage

| Invariant                                                   | Existing test or independent probe                                                                                                                                                                                                | Can it fail?                                                                                                                                                               |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plain translation makes no availability notification        | TASK-43 `camera-only setView does not notify availability listeners; selection, scene, and viewport (when read) do`                                                                                                               | Yes. Restoring unconditional view invalidation produces one notification instead of zero.                                                                                  |
| PhoneTools does not re-render on plain pan                  | TASK-43 `phone toolbar does not re-render on pan, and viewer/lease-loss disable write tools`, using React Profiler                                                                                                                | Yes. Subscribing to the whole view changes the count from two commits to three.                                                                                            |
| View-dependent availability tracks relevant geometry        | TASK-43 `a command whose availability reads view geometry still updates when the view changes` plus the viewport clause of the camera-only test                                                                                   | Yes for zoom and viewport notifications. It misses translation after a zoom-only read, dependencies after cleanup, and the displayed Fit board state.                      |
| Non-geometry view inputs update availability                | TASK-43 selection clause, independent plugin commands that read `focus` and `following`                                                                                                                                           | Removing selection invalidation fails the stock test. The two independent plugin probes fail on the candidate.                                                             |
| Scene changes notify with the selection unchanged           | Both stock scene cases delete the selected node. An independent scene-title-only change leaves selection unchanged.                                                                                                               | Removing the standalone scene branch survives the stock case and fails the independent probe.                                                                              |
| Status and history each notify                              | TASK-20 `subscribeAvailability notifies on view, session, status, history…`                                                                                                                                                       | Both mutants fail independently. The phone history probe shows that a notification can reach the editor while the UI remains stale.                                        |
| Viewer downgrade and lease loss disable writes with reasons | TASK-43 Profiler test checks only Sticky disappearing. Independent live role/lease probe checks Sticky, Text, Insert, Undo and Redo. Independent permissive plugin probes observe the editor's reason and verify execution fails. | Removing either editor permission predicate survives the Profiler test and fails the corresponding independent plugin probe. Disabled phone Undo has no accessible reason. |
| Registrations notify                                        | TASK-20 test observes plugin shutdown at editor disposal. Independent live command unregister/re-register probe checks direct availability and listens for both transitions.                                                      | Removing the activation notification survives the stock test. The live registration probe fails on both commits.                                                           |
| Availability is computed once per notification              | No stock test counts command availability calls. Independent phone selection and desktop Shapes probes instrument `editor.availability`.                                                                                          | The candidate evaluates Sticky three times for one phone selection notification and four times on a desktop render with zero notifications.                                |
| Execution retains validation                                | Existing object-command regression suite plus independent permissive plugin role/lease probes                                                                                                                                     | The role/lease probes reject execution without relying on the plugin's advisory answer. The implementation diff leaves the execution path in place.                        |
| Per-editor isolation                                        | Source inspection plus independent two-editor probe                                                                                                                                                                               | Priming a camera reader in editor A did not notify editor B on pan.                                                                                                        |

## Mutants

Each source change was applied individually in a disposable copy, ran against the named case, and was removed from that copy before the next mutant.

| Mutant                                                               | Test                                                       | Result                                                                 |
| -------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| Make every view patch invalidate availability                        | TASK-43 camera-only test                                   | Killed, 1 notification versus 0.                                       |
| Stop recording the camera read                                       | TASK-43 declared geometry case                             | Killed, 0 versus 1.                                                    |
| Remove `setViewport` notification                                    | TASK-43 camera-only test                                   | Killed, 2 total versus 3.                                              |
| Subscribe PhoneTools to the entire view                              | TASK-43 Profiler case                                      | Killed, 3 commits versus 2.                                            |
| Ignore lease read-only in the editor predicate                       | TASK-43 Profiler case, then independent permissive command | Survived stock; killed independently by an available write command.    |
| Ignore viewer/commenter in the editor predicate                      | TASK-43 Profiler case, then independent permissive command | Survived stock; killed independently by an available write command.    |
| Drop the status subscription notification                            | TASK-20 availability case                                  | Killed, 2 versus 3.                                                    |
| Drop the history subscription notification                           | TASK-20 availability case                                  | Killed, 3 versus 4.                                                    |
| Remove initial plugin activation notification                        | TASK-20 availability case                                  | Survived. Its first selection update supplies the notification anyway. |
| Omit selection comparison                                            | TASK-43 camera-only test                                   | Killed, 0 versus 1.                                                    |
| Remove the notification when scene changes without selection cleanup | TASK-43 camera-only test, then independent scene-only case | Survived stock; killed independently, 0 versus 1.                      |

## Defects

### RV43-01 · High · Phone displays stale command states

On a phone, open **More** while the history target is null, then set it to a valid transaction and fire the history subscription without changing the scene. `editor.availability("core.history.undo", {})` becomes available, while the visible Undo button stays disabled. Likewise, open More before reporting viewport dimensions, call `setViewport({ width: 800, height: 600 })` on a nonempty board, and observe Fit board remaining disabled while direct availability is true. Both fail in the parent as well. `PhoneTools` subscribes to the result of Sticky availability only. Updates that leave that boolean unchanged cannot update the other controls that call availability in render.

**Fix.** Subscribe the visible toolbar and open menu to cached availability for the command IDs and inputs they display. Add focused tests with no incidental scene, selection, or status render. [Phone menu and subscription](/Users/julianshen/prj/blanco-t43/packages/react/src/phone-toolbar.tsx)

### RV43-02 · High · Editor omits readable view inputs and Previous view

Register a command with availability `context.view.focus !== null` or `context.view.following !== null`, subscribe, then run a second command calling `setView` for that property alone. Each direct availability result turns true, yet no listener runs. Separately, subscribe to built-in `core.view.previous` without priming a camera reader, pan once, then execute Previous view. Direct availability changes false → true → false, while the subscription sees neither edge. These probes pass in the parent.

**Fix.** Account for relevant readable view fields and treat the presence of a saved camera as an explicit availability input. Coalesce ordinary pans that leave that presence unchanged and avoid invalidating unrelated toolbar entries. [Editor view invalidation and saved camera](/Users/julianshen/prj/blanco-t43/packages/editor/src/create-editor.ts) · [Previous view command](/Users/julianshen/prj/blanco-t43/packages/editor/src/commands.ts)

### RV43-03 · High · Any camera read permanently turns translations back into availability work

Register a plugin with availability dependent only on `context.view.camera.zoom > 1`, query it at zoom 1, then pan without changing zoom. The candidate emits one notification. Remove the command through its registration cleanup and pan again. It still emits one. `readsCamera` is editor-wide and stays true once any command reads the camera object. `readsViewport` has the same lifetime issue. This leaves the A-09 optimization dependent on which commands were previously queried in a view.

**Fix.** Track relevant fields per registered command and discard dependency records on unregister. Keep zoom-only reads insensitive to offsets. For a command whose answer genuinely depends on translation, update that command's consumers without re-running unrelated preflight. [Camera and viewport tracking](/Users/julianshen/prj/blanco-t43/packages/editor/src/create-editor.ts)

### RV43-04 · Medium · Live register and unregister do not publish availability changes

Retain the registry from a plugin's `activate`, register a declared command, and subscribe after setup. Invoke the command registration cleanup, then register the same command again on a separate tick. The query transitions available → unknown → available, while the subscription records zero events. The parent behaves the same. The activation/deactivation callback in the registry wrapper does not cover individual live registration calls or their cleanup.

**Fix.** Notify on successful availability-relevant registration and cleanup at the mutation site. Test unregister and re-register after activation, including availability that depends on registered shapes. [Registry implementation](/Users/julianshen/prj/blanco-t43/packages/editor/src/registry.ts)

### RV43-05 · Medium · Repeated preflight remains in phone and desktop render paths

Spy on `editor.availability` after mounting. Change selection once on phone and flush the microtask. There is one availability notification and three Sticky preflights. In desktop layout, open Shapes and observe four Sticky preflights without any availability notification, even though the toggle affects only the Shapes popup. Stabilizing the snapshot function identity does not cache its result. Desktop also computes availability in its snapshot and action render loop. These probes fail on the parent too, so that part of the task remains incomplete.

**Fix.** Compute an immutable availability snapshot for displayed command arguments on relevant input changes. Use cached reads in `getSnapshot` and render and retain full validation on execution. [Phone subscription](/Users/julianshen/prj/blanco-t43/packages/react/src/phone-toolbar.tsx) · [Desktop toolbar](/Users/julianshen/prj/blanco-t43/packages/react/src/board-chrome.tsx)

### RV43-06 · Medium · Read-only phone controls lack reasons and quick writes ignore unavailable status

The independent live downgrade and lease-loss probe verified that Sticky, Text and Insert disappear and that Undo/Redo are disabled while view actions remain usable. A viewer's disabled Undo has neither an accessible description nor a title, and the phone render discards the reason from the editor. The task calls for disabled write tools with reasons. The existing header can label the overall viewer or lease state. It does not attach a reason to the remaining controls. Also, with an editor role, notify a switch from online to either opening or closed. Sticky remains visible and enabled in both cases even though BoardRoot considers the status non-writable. These behaviors predate the candidate.

**Fix.** Use the effective role and writability of the current session when deriving phone tools. Apply the brief's disabled-with-reason treatment to available placements for write controls, including the More menu, and cover both live loss and recovery. [Phone controls](/Users/julianshen/prj/blanco-t43/packages/react/src/phone-toolbar.tsx) · [BoardRoot writability](/Users/julianshen/prj/blanco-t43/packages/react/src/board-chrome.tsx)

## Rule violations

No file-scope violation in `5ca40d0`. The diff changes implementation and tests in the two allowed source directories plus the implementer's report. Existing contracts, package manifests and lockfile are unchanged. Added dependency flags live inside each editor instance. The index in `sameIds` compares ordered IDs; identities remain IDs. The editor adds no DOM, Konva, Yjs or Node dependency. The implementer reported no new `[draft]` decision. Runtime camera-read detection still needs the corrections above to satisfy the brief's dependency semantics.

## Not checked

Real-device gestures and screen-reader announcements were outside this run. The accessibility probe checked the rendered control and accessible-description attributes in jsdom. The performance proxy uses Chromium at a phone viewport and CPU throttle and measures frame intervals.
