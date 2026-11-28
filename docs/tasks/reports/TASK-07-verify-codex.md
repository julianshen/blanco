# TASK-07 verification — Codex

## Verdict

**Fail.** The scoped checks pass, but independent probes reproduce lifecycle, failure-isolation, selection and input-validation defects. The existing 12 tests cover important happy paths; several test names claim invariants their assertions do not establish.

Eight implementation mutants were run against the unchanged existing tests in temporary copies: five were killed and three survived. Thirteen additional temporary probes produced nine failing cases, grouped into eight defects below; four probes passed, including normal reverse cleanup, exact fit geometry, commenter/lease read-only command enforcement, and Unicode/deep nesting.

Scope: editor source and its task/spec/contracts. No implementation file was edited, including the local adapter import. Antigravity retains ownership of local.

## Done-check output

Independently run from the live checkout:

```text
npx vitest run packages/editor
Test Files  3 passed (3)
Tests       12 passed (12)
(exit 0)

npm run typecheck -w @blanco/editor
> @blanco/editor@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
(exit 0)

npx eslint packages/editor --max-warnings 0
(no output; exit 0)

npx prettier --check packages/editor
Checking formatting...
All matched files use Prettier code style!
(exit 0)
```

`git status --short packages/editor` showed modified index.ts and seven untracked implementation/test files. `git diff -- packages/editor` showed only the three entrypoint exports. All untracked sources were read directly. No diff exists for editor contracts.ts or package.json.

Temporary verification directory:
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task07-verify-i4miun_t`.
Each mutant has its own copied editor source, Vitest configuration and result.txt. Only the temporary directory contains a node_modules symlink. `baseline/src/probes.test.ts` contains the extra probes; `probes-result.txt` records their failures. No symlink or probe was created inside the repository.

## Invariant coverage

Existing test names, abbreviated below:

- **L1**, create-editor.test.ts: “hard rule 3, D-05: two editors on one session have independent view, preview, tools and registrations; disposing one leaves the other working”.
- **L2**: “hard rule 4: double cleanup and double dispose are safe; after dispose no listener fires”.
- **L3**: “hard rule 6: a tool that previews for 50 moves and then commits causes exactly one submit; cancelled after 50 moves causes none and leaves preview() null”.
- **L4**: “drops removed node ids from selection when session emits a scene update”.
- **L5**: “read-only tool commit returns PERMISSION_DENIED without submitting”.
- **C1**, commands.test.ts: “E-01: zoom at a screen point keeps the world point under it within 1e-9 for zoom in and out, and clamps at the range limits”.
- **C2**: “E-01, E-02: fit, previous, select, tool, and group enter/exit commands behave accurately”.
- **C3**: “arch p9: view commands run for a viewer; write commands are unavailable with a reason”.
- **R1**, registry.test.ts: “product p13: a duplicate registration returns CONFLICT; a failing plugin is failed, its partial registrations are gone, and the next plugin is active”.
- **R2**: “arch p10: a plugin requiring an undeclared capability is inactive with the reason”.
- **R3**: “T-02: unloading the plugin whose tool is active leaves core.select active and no preview”.
- **R4**: “collectRuleSet returns the shapes and rules of every plugin and CONFLICT for duplicates”.

| Invariant                                                            | Existing test      | Can it fail / gap                                                                                                                                                       |
| -------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact initial view                                                   | L1                 | Yes: compares all initial fields.                                                                                                                                       |
| Independent camera/selection on one session                          | L1                 | Yes; shared-view mutant killed.                                                                                                                                         |
| Independent preview/tools/registrations                              | None effectively   | L1 uses no plugins and never creates a preview or changes tool. Its name overstates coverage.                                                                           |
| Disposing one editor leaves another working and never closes session | L1                 | Yes: surviving editor selects and close count remains zero.                                                                                                             |
| Dispose cancels tool and clears preview; twice safe                  | L2                 | Yes for nonthrowing cancel; no throwing cleanup/cancel or retained-context test.                                                                                        |
| Plugin cleanups in reverse activation order                          | None               | Additional normal-path probe passes; throwing cleanup fails.                                                                                                            |
| Subscription cleanup is repeatable                                   | L2                 | Yes for view/preview cleanup calls. Removing preview unsubscription is killed.                                                                                          |
| Dispose drops still-subscribed listeners                             | None effectively   | L2 explicitly unsubscribes both listeners before disposal, so it does not establish disposal's own listener removal.                                                    |
| Pointer phases reach the tool                                        | L3                 | Yes for down/move/up/cancel, indirectly through counters/preview/submission.                                                                                            |
| Fifty previews never submit; release submits once with description   | L3                 | Yes; preview-submits mutant killed.                                                                                                                                     |
| Cancel after fifty moves submits nothing and clears preview          | L3                 | Yes; tool.cancel intentionally does not clear it itself.                                                                                                                |
| Tool switch cancels the outgoing tool                                | Partial L2/L3      | Tests switch into tools, not between two active custom tools with cancellation assertions.                                                                              |
| Unregistering active tool cancels it, falls back and clears preview  | R3 partial         | Fallback/preview asserted; cancel callback is a no-op and never counted. EV7-01.                                                                                        |
| Read-only commit refuses session.submit                              | L5                 | Yes for viewer role. Does not create a preview or check its removal. EV7-02.                                                                                            |
| sdkMajor other than 1 rejected before activation                     | None               | SDK-check removal survives.                                                                                                                                             |
| Missing required capability prevents activation with UNAVAILABLE     | R2                 | Yes: activation flag, status and code. Does not assert message names the capability.                                                                                    |
| Duplicate registration returns CONFLICT                              | R1/R4              | Yes for shape registration; separate command/tool/rules collisions are not exercised.                                                                                   |
| Manifest membership and namespace checks                             | None               | No malformed shape/command manifest or namespace cases.                                                                                                                 |
| Registration failure rolls back everything from that plugin          | R1 partial         | It asserts failed status/cleanup count but never inspects the partial shape. Rollback-removal mutant survives.                                                          |
| Explicit activate Result failure rolls back and later plugins work   | None               | R1 returns success after a failed registration, not a failed activate Result.                                                                                           |
| Plugin failures leave other plugins editable                         | R1 partial         | Later command works for registration conflict. Throwing activation/cleanup untested and fail probes.                                                                    |
| Built-ins use public registration                                    | Indirect all tests | Inspection confirms createCorePlugin registers commands/tool through the scoped registry.                                                                               |
| Unknown execute ID returns NOT_FOUND                                 | C2                 | Yes, checks code.                                                                                                                                                       |
| Unavailable command returns RULE_VIOLATION/reason and does not run   | C3 partial         | Read-only gate tested; arbitrary plugin availability=false and exact reason propagation untested.                                                                       |
| Viewer can use view commands but not writes                          | C3                 | Yes; role-gate mutant killed.                                                                                                                                           |
| Commenter / read-only status write restrictions                      | None               | Additional probes pass for plugin commands; existing L5 only tests viewer commit.                                                                                       |
| Pan offset                                                           | L1/C3              | Yes at ordinary magnitudes; no overflow test.                                                                                                                           |
| Zoom anchoring in/out within 1e-9                                    | C1                 | Yes; offset-sign mutant killed.                                                                                                                                         |
| Zoom clamping                                                        | C1                 | Yes on zoom value; anchor invariance at clamped limits is not asserted.                                                                                                 |
| Fit board/selection bounds and 32 px margin                          | C2 partial         | Only board fit and zoom >1 asserted; zero-margin mutant survives. No registered shape geometry or selection-fit test. Additional exact ordinary-board fit probe passes. |
| Fit unavailable without viewport / content                           | C2 partial         | No viewport covered; empty scene/selection and invalid viewport untested.                                                                                               |
| Previous camera before last pan/zoom/fit; no-history unavailable     | C2 partial         | One fit-to-initial round trip and exhausted history tested, not successive pans/zooms.                                                                                  |
| Selection keeps known IDs, deduplicates, drops unknown IDs           | C2                 | Yes for nodes; known edge IDs fail EV7-06.                                                                                                                              |
| Session removal updates selection                                    | L4                 | Yes for nodes; unrelated updates incorrectly discard selected edges by inspection.                                                                                      |
| Clear selection                                                      | C2                 | Yes.                                                                                                                                                                    |
| Unknown tool returns NOT_FOUND                                       | C2                 | Yes.                                                                                                                                                                    |
| Group entry only one level and exit one level                        | C2                 | Yes for parent chains; no group-type distinction in available contracts.                                                                                                |
| Group path truncates after remote deletion                           | None               | Implementation inspected, not covered by existing tests.                                                                                                                |
| Built-in bad JSON inputs return VALIDATION                           | None               | EV7-07; availability intercepts some malformed inputs.                                                                                                                  |
| collectRuleSet gathers every plugin's shapes/rules                   | R4 partial         | Checks one shape from first plugin and one rules owner from second, not every registered item.                                                                          |
| collectRuleSet duplicate CONFLICT                                    | R4                 | Yes for duplicate first shape; no duplicate-rules-only case.                                                                                                            |

## Mutants

Each mutation was applied only to its own temporary copy. Existing test suite only; extra probes were added afterwards to the baseline copy.

| Change                                                                | Result                                         |
| --------------------------------------------------------------------- | ---------------------------------------------- |
| Move viewState to module scope, shared by editor instances            | **Killed**: 3 tests fail, including isolation. |
| Remove previewListeners.delete(listener) from unsubscribe             | **Killed**: 1 test fails (L2).                 |
| Make every setPreview call session.submit([])                         | **Killed**: 1 test fails (L3).                 |
| Remove scoped.rollback calls from registration-failure/disposal paths | **Survived**: all 12 tests pass.               |
| Change zoom offsetX from atX - worldX * nextZoom to plus              | **Killed**: 1 test fails (C1).                 |
| Disable read-only command gate in checkAvailability                   | **Killed**: 1 test fails (C3).                 |
| Disable sdkMajor rejection in registry activation/collection          | **Survived**: all 12 tests pass.               |
| Change FIT_MARGIN_CSS from 32 to 0                                    | **Survived**: all 12 tests pass.               |

The unchanged temporary baseline also passed all 12 tests. Thus these are behavioral failures/survivors, not module-resolution or compile failures.

## Defects

### EV7-01 — Major: active-tool unload never calls cancel

**Requirement:** TASK-07 tool host explicitly includes plugin unload among cancellation paths. T-02 and product P-03 require complete unloading.

**Location:** registry.ts registerTool cleanup deletes the definition before onToolRemoved; create-editor.ts handleToolRemoved only clears preview and changes view.tool.

**Reproduction:** register p.drag with cancel incrementing a counter, retain registerTool's cleanup, activate p.drag, start a preview, invoke that cleanup. The preview becomes null and tool becomes core.select, but the cancellation counter is **0**, expected **1**. Existing R3 deliberately uses a no-op cancel, so it misses this.

**Fix:** call the outgoing definition's cancel with its ToolContext before deleting it (or pass the definition to a host cancellation callback). Always clear the preview and then switch. Add a counted cancellation regression.

### EV7-02 — Medium: denied commit leaves a stale preview

**Requirement:** ToolContext.commit clears the preview; read-only views must refuse submission.

**Location:** create-editor.ts:84–98 returns PERMISSION_DENIED before setPreview(null).

**Reproduction:** viewer session; tool down calls setPreview({nodes:[],edges:[]}); tool up calls ctx.commit([], "denied"). Submission count stays zero, but preview remains the object instead of null. Temporary probe fails; existing L5 never creates a preview.

**Fix:** clear preview on every completed commit attempt, including permission denial and returned submission rejection, and test a session becoming read-only during a gesture.

### EV7-03 — Major: throwing activation aborts the whole editor

**Requirement:** product P-05: “Identify the failing object and keep others editable.” The task requires plugin failure isolation.

**Location:** registry.ts:247 directly invokes plugin.activate without an isolation boundary; status/rollback only handle returned Results.

**Reproduction:** plugins [bad, good], where bad.activate throws Error("bad activation") and good.activate records activation. createEditor throws; good is never activated and no editor/status is returned. Temporary probe expected an isolated failed plugin and failed.

**Fix:** isolate frontend plugin activation exceptions, roll back partial registrations, identify that plugin as failed and continue. This is the frontend plugin-lifecycle guarantee, not the R-24 rule that domain-pipeline programming exceptions propagate. Add a thrown activation after a successful partial registration, not just a returned registration conflict.

### EV7-04 — Major: throwing cleanup permanently interrupts disposal

**Requirement:** hard rules 3/4 and TASK-07 disposal: run every plugin cleanup in reverse order, drop subscriptions and make repeated disposal safe.

**Location:** create-editor.ts:245–251 and registry.ts:260–275.

**Reproduction:** activate A then B; B's cleanup records B and throws. Call dispose, catch its error, then dispose again. Actual cleanup order is only `["b"]`; A is never cleaned. disposed was set before registry.dispose, so the second call cannot finish. Session unsubscribe and listener clearing are after the interrupted call and are skipped. The temporary probe records the missing A cleanup; subscription leakage also follows directly from this control flow.

**Fix:** use per-cleanup error isolation and outer finally cleanup so all plugins and editor subscriptions are released even if one cleanup fails. Tool cancellation also needs finally-based preview cleanup. Report or rethrow failures after releasing all resources, rather than abandoning cleanup.

### EV7-05 — Major: retained tool contexts remain live after dispose

**Requirement:** disposal releases the view's tools/subscriptions and must leave no active tool effects (hard rules 3/4, T-02).

**Location:** create-editor.ts toolContext.commit, setPreview and setView closures lack a disposed guard.

**Reproduction:** retain the ToolContext from pointer down, dispose the editor, then call retained.commit([], "late") and retained.setPreview({nodes:[],edges:[]}). Actual session submit count becomes **1** after disposal; source also permits preview resurrection. This requires no type cast or direct mutation, only retaining a documented context, as an asynchronous tool might do.

**Fix:** invalidate tool contexts when disposed/unloaded/switched/cancelled, or at least guard mutating host callbacks after disposal. Late commit must return UNAVAILABLE and no submit; late view/preview writes must have no effect. Add a regression with a delayed tool callback.

### EV7-06 — Medium: known edge IDs cannot be selected

**Requirement:** core.select.set replaces selection and drops unknown IDs. Scene edges are known objects; the task does not restrict selection to nodes.

**Location:** commands.ts:264 uses only scene.nodes for the known-ID set; create-editor.ts session subscription likewise uses only node IDs.

**Reproduction:** scene contains edge e; execute core.select.set with `{ids:["e"]}`. Result is ok but selection is `[]`, expected `["e"]`. Even an edge selection set through a plugin's setView is removed on the next unrelated scene update by the subscription filter.

**Fix:** use the union of live node and edge IDs for selection admission/removal filtering. Keep groupPath filtering node-only. Add selection and unrelated-update tests with edges.

### EV7-07 — Medium: malformed commands return the wrong problem code

**Requirement:** TASK-07 built-in JSON inputs must be validated and return VALIDATION for bad input.

**Location:** commands.ts fit/group-enter availability checks and create-editor.ts execute's availability-first flow.

**Reproduction:** `execute("core.view.fit", {}, "host")` returns RULE_VIOLATION (“Invalid fit target”), not VALIDATION. The same control flow exists for `core.group.enter` with `{}`. The temporary probe fails on fit; group behavior is confirmed by its availability/run branches. The validation in run is unreachable for these malformed inputs.

**Fix:** separate input validation from contextual availability or ensure malformed built-in inputs reach a VALIDATION Result before availability gating. Add malformed inputs for every built-in, including commands currently unavailable for legitimate contextual reasons.

### EV7-08 — Medium: accepted camera operations can produce Infinity/NaN

**Requirement:** built-ins validate input and provide usable camera navigation/zoom anchoring (E-01). Extreme-value probes required by VERIFY.md expose unchecked arithmetic.

**Location:** commands.ts pan arithmetic, zoom arithmetic, and fit viewport checks; create-editor.ts setViewport accepts arbitrary numeric values.

**Reproduction A:** pan by `{dx:Number.MAX_VALUE,dy:0}` twice. Both finite inputs succeed; the second creates offsetX Infinity. The temporary probe expecting rejection fails.

**Reproduction B:** setViewport({width:NaN,height:600}), then fit board on the ordinary seed scene. `width <= 0` does not catch NaN; fit returns ok with nonfinite camera values. The corresponding temporary probe also fails. Zoom likewise checks its inputs but not resulting arithmetic.

**Fix:** validate finite positive viewport sizes and finite resulting camera values before committing view/history changes. Return VALIDATION or safely retain the prior camera when results are not representable. Test overflow and nonfinite viewport input independently from ordinary zoom/clamp tests.

## Rule violations

- **Scope:** only this report was written in the repository. All mutation/probe artifacts are outside it. No local/rules/editor implementation was changed by this verification.
- **Protected declarations/dependencies:** editor contracts.ts and package.json are unchanged relative to git; no new dependency observed. Historical write provenance for already committed prerequisite declarations cannot be reconstructed from this working diff.
- **Pure package boundaries:** no DOM, Konva, React, Yjs or Node API usage found in the editor's production implementation. No array-index object identity was found; object identities are IDs.
- **State:** operational state/listeners/maps are allocated per createEditor/createEditorRegistry call. INITIAL_VIEW, coreSelectTool and VIEW_COMMAND_IDS are module-scoped static definitions. VIEW_COMMAND_IDS is a mutable JavaScript Set exposed through a ReadonlySet type; no implementation path mutates it, but runtime immutability is not enforced. L1 does not prove all preview/tool/registry isolation claims.
- **Hard-rule failures:** cancellation/disposal defects above violate the requested lifecycle contract. Hard rule 6's ordinary 50-move/no-intermediate-submit path is substantively tested and passed independent mutation testing.
- **Test discipline:** L4/L5 titles do not start with requirement IDs. More importantly, missing SDK/manifest cases and ineffective rollback/fit assertions leave material brief invariants unverified by the submitted suite.

Draft-guess audit:

- Draft command IDs/core.select are explicitly allowed by the brief.
- The 32 px fit margin is explicitly specified; ordinary exact-fit probe passed, but the submitted test does not enforce the margin.
- One previous-camera slot matches the brief's “before the last pan, zoom or fit”; clearing after restore is a reasonable disclosed choice, not a demonstrated defect.
- Parent-based group entry implements the specified one-level rule. The contracts expose no general group/container discriminator; treating every direct-child node as enterable needs a future shape/group contract if that is to be restricted.
- Exact rules.pluginId/manifest.id matching and tool namespace validation are consistent with the ownership and public-registry model; tools are absent from Manifest's lists, as the report notes.
- Viewer/commenter/read-only status gates match the task; additional commenter and lease-read-only command probes passed. However, CommandDefinition has no view/write classification, and the implementation classifies only the hardcoded core IDs as view commands. Custom plugin view commands therefore need a contract decision before they can remain available in read-only sessions.

## Not checked

- No renderer/DOM focus, physical pointer devices, keyboard shortcuts, text/IME, Konva, React, real persistence or adapter integration; these are outside TASK-07.
- No exhaustive numerical proof, arbitrary adversarial plugin behavior or memory-leak measurement. Temporary probes covered duplicate/unusual Unicode IDs, 200 nested nodes, normal exact fit, extreme finite pan values, NaN viewport, plugin exceptions and delayed tool callbacks.
- No full-package mutation testing beyond the eight listed mutations. The surviving mutants identify concrete coverage gaps; a killed mutant does not establish exhaustive correctness of its invariant.
- No root-wide check or edits to concurrent work. This report should be resolved before relying on editor teardown and plugin unloading in the UI.
