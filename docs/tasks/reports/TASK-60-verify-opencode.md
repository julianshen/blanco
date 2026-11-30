# TASK-60 and TASK-62 verification (OpenCode)

Verifier: OpenCode. Codex wrote both changes; this report is an independent reproduction.

Base: `ba94ae5` plus the uncommitted working-tree changes for TASK-60 and TASK-62. `apps/server` was
left untouched, as asked. All mutations were made in a scratch copy outside the repository
(`/var/folders/.../opencode/blanco-scratch`); the working tree was not modified except this report.

## Verdicts

| Task    | Verdict                                                               |
| ------- | --------------------------------------------------------------------- |
| TASK-60 | **PASS**, conditional on TASK60-01 being tracked as a wire follow-up. |
| TASK-62 | **PASS**.                                                             |

No blocking defect was found. The findings below are one disclosed live-wire gap, one reproduced
test-strength gap, and observations.

## Checks run (scoped)

`apps/server` is being re-verified by Codex, so the full `npm run check` was not used; the scoped
equivalents were run instead.

```text
$ npx vitest run packages/session packages/shared-client packages/local packages/react plugins/workshop plugins/flow
Test Files  24 passed (24)
     Tests  303 passed (303)

$ npm run typecheck -w @blanco/session -w @blanco/shared-client -w @blanco/local \
    -w @blanco/react -w @blanco/plugin-workshop -w @blanco/plugin-flow
(exit 0 in all six workspaces)

$ npx eslint packages/session packages/shared-client packages/local packages/react \
    plugins/workshop plugins/flow --max-warnings 0
(exit 0, no output)

$ npx prettier --check packages/session packages/shared-client packages/local packages/react \
    plugins/workshop plugins/flow
All matched files use Prettier code style!

$ git diff --check -- packages/session packages/shared-client packages/local packages/react \
    plugins/workshop plugins/flow
(exit 0)

$ npx vitest run tools/types/public-types.test.js
Test Files  1 passed (1)
     Tests  23 passed (23)

$ npx vitest run tools/client-state
Test Files  1 passed (1)
     Tests  49 passed (49)

$ (apps/demo) npx playwright test e2e/example-plugin-ui.test.ts -g "Brainstorming|Swimlane"
4 passed (6.0s)
```

## TASK-60: remote-change attribution

Probe first, then mutate in the scratch copy; every mutation below made the named committed test
fail, then the file was restored.

| Probe                                                | Result                                                                                                                                                                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Attribution only for remote, never local/own         | Pass. `shared-adapter.ts:1186-1191` sets it only when `commit.actor.id !== options.actor.id`; local submit publishes with no `attributionById` (`:465`). Making it unconditional fails 2 committed tests.          |
| Preserved through catch-up                           | Pass. Catch-up partitions affected IDs by the latest author (`publishChanges`, `:714-741`). Dropping `attributionById` from the final replay fails 4 committed tests.                                              |
| Preserved through checkpoint correction              | Pass. `drain` keeps per-ID attribution while `source` becomes `correction`; the committed checkpoint test fails under the same mutation.                                                                           |
| Caption for the latest remote change, then fades     | Pass. `change-attribution.tsx` stores one update per object, 5 s timer, newer update survives an older timer (`:115-126`). Desktop test advances 10 s and is empty.                                                |
| Caption never remounts a focused input (hard rule 7) | Pass. Adding a `key` to the generic inspector textarea that changes with `node.pose` makes the committed TASK-60 test fail on `getByLabelText("body") === input`. The real code keeps the element.                 |
| Drafts banner names the deleting member              | Pass. `drafts.tsx:282-285` uses the deletion record; making it ignore `deletion` fails the banner test ("Yuki deleted Walking time").                                                                              |
| Two providers independent                            | Pass in the implementation. A stronger scratch probe (force provider B to re-render after provider A receives Ian's change) passes on the real code and fails when the store is made module-global. See TASK60-02. |
| No Konva/Yjs in the public type                      | Pass. `tools/types` 23/23. Adding `engine?: import("konva/lib/Node").Node` to `Change` makes `workspacePublicTypes` report the path through `Change -> engine -> konva`.                                           |

### Findings

- **TASK60-01 (medium, disclosed).** Live history verbs never arrive. `Txn`
  (`packages/model/src/wire.ts:247`) and `CommitFrame` (`:353`) have no `description`;
  `attributionOf` (`shared-adapter.ts:80-86`) reads a `description` that the current authority
  never sends. The injected-frame tests exercise "moved", but the demo/authority path always falls
  back to "updated". The brief's "verb from the history description (P-03)" is therefore only
  conditionally met. Codex records this as a contract problem; it needs a wire field and authority
  support, which were outside this task's write scope.
- **TASK60-02 (low, test strength).** The committed two-provider test emits a change on provider A
  only; provider B never re-renders, so a module-level shared store is not detected (I made the
  store module-global in the scratch copy and the committed test still passed). A probe that
  re-renders B after A's change passes on the real code and fails on the shared mutation. Add the
  forced re-render to the committed test.
- **TASK60-03 (info).** A later local edit does not clear an unexpired remote caption: `receive`
  returns on `source === "local"` before touching `updates` (`:94`). The line can remain for up to
  5 s after the user edits the same object. This matches "latest remote change" literally; confirm
  whether the product wants a local edit to clear it.

Not verified: real-browser focus across a live remote client (the demo is local-only), screen
readers, and physical devices/IME.

## TASK-62: Workshop and Flow panels

Reproduced unit-level, then in the real demo at `390 x 844` with Playwright/Chromium (port 4173 was
free; the server was stopped afterwards).

| Probe                                            | Result                                                                                                                                                                                                |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Commands only for command-only fields            | Pass. Candidate sheet/desktop have zero text inputs; votes go through `domain.run` (`blanco.workshop.vote`). Rules reject raw `field.set` on `votes` (`plugins/workshop/src/rules/rules.ts:288-292`). |
| One transaction per edit                         | Pass, in the demo via `window.__blancoTest.writes()`: theme title `+1`, candidate vote `+1`, lane title `+1`.                                                                                         |
| Focus kept across remote updates (hard rule 7)   | Pass. Panel tests assert the same input element and `activeElement` after a remote `node.place`; keying bound text by session `seq` fails all 4 theme/lane tests.                                     |
| Read-only where no command exists                | Pass. Lane "Responsible role" and candidate round/idea are text, not inputs (candidate panel: 0 textboxes; lane panel: 1 textbox, the title).                                                         |
| Accessible names start with visible text (2.5.3) | Pass in the browser: theme select, "Candidate details for …", lane select and vote buttons all start with their visible text.                                                                         |
| 44 x 44 phone targets                            | Pass at `390 x 844`: theme 338x44, theme title 388x44, candidate selector 318x44, +1 vote 60.8x44, Retract 92.8x44, lane 140x44, lane title 388x44.                                                   |

Read-only contract gaps are correct: `blanco.flow.setLane` moves one step and keeps its role aligned
(`plugins/flow/src/rules/rules.ts:148-226`; validation at `:414-420`), so there is no lane-wide role
command; Workshop has no candidate round/idea reassignment command and membership is per-sticky
`themeId`.

### Findings

- **TASK62-01 (low, test coverage).** The committed tests verify the exact name "Candidate details
  for …" but do not assert label-in-name for the new theme/lane trigger buttons, and no scoped test
  checks 44 x 44 for the new controls. I verified both in Chromium (numbers above). Add a small
  name-and-size assertion so a future edit cannot silently regress them.
- **TASK62-02 (info).** The 44 x 44 guarantee at 390 px is also supplied by the shared
  `.blanco-phone :is(button, a, input, textarea, select, …)` rule
  (`packages/react/src/phone-styles.ts:66-70`, `!important`). Removing only the plugins'
  `min-height` in the scratch copy did not lower the measured size in the demo, so the plugin rule
  is redundant there but useful for hosts that render the surface outside `.blanco-phone`.
- **TASK62-03 (info).** The disclosed contract gaps (lane role, candidate links, theme membership)
  match the brief's read-only rule and should go to the disposition list; they are not defects in
  this change.

Not verified: physical-device touch targets, on-screen keyboard and IME behaviour; those need a
physical device.

## Mutation record (scratch copy only)

| Mutation                                                 | Observed failure                      |
| -------------------------------------------------------- | ------------------------------------- |
| Attribute own commits too                                | 2 TASK-60 shared-adapter tests        |
| Drop `attributionById` from the final catch-up replay    | 4 TASK-60 shared-adapter tests        |
| Ignore the deletion record in the drafts banner          | 1 TASK-60 drafts test                 |
| Share the attribution store at module scope              | scratch forced-re-render probe only   |
| Add `engine?: import("konva/lib/Node").Node` to `Change` | `tools/types` workspace check         |
| Key the inspector textarea by `node.pose`                | committed TASK-60 input-identity test |
| Key bound text by session `seq`                          | 4 TASK-62 panel focus tests           |
| Remove plugin `min-height` (with phone styles intact)    | none; demonstrates TASK62-02          |

All scratch files were restored. No repository file outside this report was changed.
