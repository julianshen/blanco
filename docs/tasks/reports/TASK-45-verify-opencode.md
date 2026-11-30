# TASK-45 presence UI verification

## Verdict

**Pass with fixes.** The required presence flows work: publishing is suppressed during drag
previews and IME composition, unmount clears presence, Follow tracks the remote centre and zoom and
stops on a local pan or Escape, overlays are non-listening and absent from SVG/PNG export, a
presence-only update neither rebuilds the index nor notifies availability, late subscribers receive
the current members, and the 390 × 844 avatars are 44 px. Two edge defects remain.

The reviewed source files matched the working tree by SHA-256 when the copy was made; the
temporary `presence.test.tsx` additionally contains the two independent probes. Tests ran in
`/tmp/blanco-task45-verify.b953nv`; mutants ran in `/tmp/blanco-t45-mut{1..5}.*`. Only this report
was written in the repository.

## Done-check output

| Command                                                                                                                                                                | Result                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `npx vitest run packages/react/src packages/konva/src packages/shared-client/src`                                                                                      | 22 files passed, 149 tests passed    |
| `npm run typecheck -w @blanco/react -w @blanco/konva -w @blanco/shared-client -w @blanco/demo`                                                                         | all four projects exited 0           |
| `npx eslint packages/react packages/konva packages/shared-client apps/demo/e2e/presence-page.tsx apps/demo/e2e/presence.test.ts --max-warnings 0`                      | exit 0, no output                    |
| `npx prettier --check packages/react packages/konva packages/shared-client apps/demo/e2e/presence-page.tsx apps/demo/e2e/presence.test.ts apps/demo/e2e/presence.html` | all matched files use Prettier style |
| `npm run e2e -w @blanco/demo -- e2e/presence.test.ts --timeout=12000`                                                                                                  | 3 passed (4.5s)                      |

The demo lint command now passes in the actual tree. The implementer’s report still describes the
temporary allowlist; `tools/eslint/policy.js` already contains the `@blanco/shared-client/testing`
demo entry.

## Invariant coverage

| Invariant                                                         | Test or evidence                                                                                                                                                                            | Can it fail?                                                                                            |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| No publish during a drag preview                                  | `hard rule 6: preview selection and cursor movement stay private until the gesture ends`; preview set, selection and cursor moved, one initial set only, the committed value after release. | Yes. Removing the `editor.preview()` guard changes the count from 1 to 3.                               |
| No text publish during IME composition                            | `C-07 and hard rule 7…`: composition start records the binding anchor; input/select during composition add no set calls; the label update does not remount the input; blur clears text.     | Yes. Letting `saveCaret` run during composition publishes a new anchor.                                 |
| `set(null)` on unmount                                            | `C-07 and D-05…`: disposing the first provider calls its port with `null`; the second provider is untouched.                                                                                | Yes. Removing `port.set(null)` leaves the last selection value instead of `null`.                       |
| Follow by centre and zoom; stop on local pan or Escape            | `TASK45-C01…`; the browser `E-01` case follows a different-width view and releases on pan and Escape.                                                                                       | Yes. Removing the camera-change stop leaves `following: "y"` on the local pan.                          |
| Overlay is non-listening                                          | `C-07: the separate non-listening presence layer…` checks the layer name and `listening() === false`; all overlay children are non-listening.                                               | Yes. Changing the layer to `listening: true` fails the stage test.                                      |
| Overlay is absent from SVG and PNG                                | `C-07: real shared sessions…` compares Bob’s exported SVG and PNG before and after remote presence appears; both are byte/string equal.                                                     | The export path reads the scene and shape definitions, not the stage; the browser comparison guards it. |
| Presence update does not rebuild the index or notify availability | `stage-cache.test.ts` asserts `builds === 1` and no extra scene frames; `C-07: member updates…` asserts no availability callback and one own set.                                           | Yes. Requesting scene frames from the presence subscription would fail the scene-frame assertion.       |
| Late subscribers see members                                      | `TASK45-C03: a late subscriber synchronously receives one current member snapshot` (shared adapter) and the UI `read()` path.                                                               | Yes. Removing the synchronous listener call leaves the call count at 0.                                 |
| Colour is never the only signal                                   | Avatars carry name/initial plus `title`/`aria-label`; cursor and selection tags carry names; remote fields show `Name · device`; the screenshot fixture has an axe scan.                    | **Fails for an empty or whitespace-only member name** (see TASK45-01); otherwise passes.                |
| 44 px avatars at 390 × 844                                        | `Q-02: a 390px header with two live avatars…` measures both avatars ≥ 44 × 44 and runs axe on the header.                                                                                   | Yes. Changing the phone target to 20 px fails the browser test.                                         |
| Two providers publish independently                               | `C-07 and D-05…` uses two sessions; selection and disposal affect only the matching port.                                                                                                   | Yes. Removing the per-provider port isolation would change the second provider’s calls.                 |

## Mutants

Each mutation ran in a separate copy outside the repository.

| Change                                              | Test                   | Result                                                      |
| --------------------------------------------------- | ---------------------- | ----------------------------------------------------------- |
| Remove the preview guard from `publish`             | preview unit case      | **Killed.** 3 sets instead of 1.                            |
| Remove `port.set(null)` from `ViewPresence.dispose` | D-05 unit case         | **Killed.** Last value is the selection instead of `null`.  |
| Remove the stop-following call on a camera change   | `TASK45-C01`           | **Killed.** `following: "y"` remains after the local pan.   |
| Make the presence Konva layer listening             | stage-cache test       | **Killed.** `listening()` is true.                          |
| Remove the synchronous late-subscriber callback     | `TASK45-C03`           | **Killed.** The listener is called 0 times instead of once. |
| Change the phone avatar target from 44 to 20 px     | 390 × 844 browser case | **Killed.** The measured avatar is below 44 px.             |

No mutant survived.

## Defects

### TASK45-01 — Medium — An empty member name leaves colour as the only signal

**Reproduction.** In the temporary React probe, emit a member with `name: ""` and render
`Board.Header`. The avatar has `textContent: ""`, `aria-label: ""` and `title: ""`; the initial is
`Array.from("".trim())[0]`, which is `undefined`. The cursor/selection tags and the `Name · device`
field label use the same empty name, so those cues can also become colour-only. The task says the
name or initial is always present. The axe header check uses names, so it does not catch this.

**Suggested fix.** Normalize the member display name when receiving presence (for example
`member.name.trim() || member.actorId || "?"`) or make every renderer fall back to the actor ID’s
first character and a nonempty accessible label.

### TASK45-02 — Low — Removing the Canvas while following leaves a stale view published

**Reproduction.** Render the provider with `Board.Canvas`, set its viewport, emit a member with a
view, follow it, and then rerender without the Canvas while keeping the provider. The Canvas
cleanup calls `presence.cursor(undefined)` and `presence.viewport(undefined)`. In `viewport`, the
followed member is found and `syncCamera` returns early because there is no viewport; no publish
occurs. The last presence value still contains `following` and the old `view` centre/zoom even
though this view has no canvas.

**Suggested fix.** In `ViewPresence.viewport(undefined)`, publish after clearing the viewport and
stop following when the local viewport is gone, so the value no longer advertises a vanished
canvas.

## Rule violations

None. The new code is in the allowed React, Konva, shared-client and demo e2e areas; C01 is in the
model and draft schema, C02 adds the declared testing subpath and demo allowlist, and C03 updates
the shared presence subscription. No new dependency, no module-level mutable target map, and the
overlays remain non-listening. The only issues are the two behavioral defects above.

## Not checked

- Physical iOS/Android devices, real IME candidate windows, touch gestures and screen-reader
  announcements. The unit composition test uses synthetic events.
- Firefox and WebKit; the browser fixture ran in Chromium.
- A production authority; the browser fixture uses the in-memory fake authority.
- The empty-name and stale-canvas probes are independent additions in the temporary copy, not
  shipped regressions.
- The implementer’s “28 passed” browser run includes 11 supplementary probes that are not in the
  repository. This verification ran the 3 presence browser cases; the other 17 shipped browser
  cases were not re-run here.

## Re-verify

**Verdict: both fixed, no regression.** TASK45-01 and TASK45-02 now have shipped regression tests,
and each test fails when its fix is reverted in a scratch copy. Re-verified against the working tree
at `d58f7ef` plus the uncommitted TASK-45 fixes. The scratch copy was
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t45-reverify.KqIFSc`; no code or test in
the repository was edited, and only this section was appended.

### TASK45-01 — Fixed

The presence receiver normalises every incoming display name to
`member.name.trim() || member.actorId` in `packages/react/src/presence.ts:155`, so avatars, canvas
tags and bound-field labels all read the same non-empty value.

| Check                  | Evidence                                                                                                                                                                                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Regression test        | `TASK45-01: one display name feeds avatars, canvas tags, and field labels` runs `""`, `" \t "` and `"  Yuki \t "`. It asserts the avatar initial, the avatar accessible name and `title`, the `Name · phone` field label, and the stage member name. |
| Revert in scratch copy | Changing the line to `name: member.name` fails all three cases (`expected '  Yuki \t ' to be 'Yuki'` and the empty/whitespace variants); the TASK45-02 case still passes. Restored.                                                                  |

### TASK45-02 — Fixed

`ViewPresence.viewport(undefined)` now falls through to `publish()` (`packages/react/src/presence.ts:201`),
and `publish` omits `view` whenever no viewport is set. Removing the Canvas while following therefore
advertises `{ device, selection, following }` with no stale centre or zoom; further peer updates stay
absent, and remounting the Canvas resumes following the latest peer view.

| Check                  | Evidence                                                                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Regression test        | `TASK45-02: removing a followed Canvas retracts its advertised view with the provider still mounted` asserts the no-view publication after unmount, an unchanged publication after a peer update, and the latest view after remount. |
| Revert in scratch copy | Removing `else publish()` from `viewport` fails the case (`expected last "vi.fn()" call ... { device: 'desktop', ... }`); the three TASK45-01 cases still pass. Restored.                                                            |

### Commands

| Command                                                                                            | Result                            |
| -------------------------------------------------------------------------------------------------- | --------------------------------- |
| `npx vitest run packages/react/src packages/konva/src packages/shared-client/src`                  | 22 files passed, 153 tests passed |
| `npm run typecheck -w @blanco/react -w @blanco/konva -w @blanco/shared-client -w @blanco/demo`     | all four projects exited 0        |
| `npm run e2e -w @blanco/demo -- e2e/presence.test.ts --timeout=12000` (`lsof -i :4173` free first) | 3 passed (4.3 s) in Chromium      |
| `npx vitest run packages/react/src/presence.test.tsx -t "TASK45-01\|TASK45-02"` (scratch, fixed)   | 4 passed, 8 skipped               |

Unchanged from the first pass: physical devices, real IME, touch and non-Chromium browsers were not
verified.
