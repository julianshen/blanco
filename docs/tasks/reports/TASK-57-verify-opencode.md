# TASK-57, TASK-58 and TASK-59 verification

Verifier: opencode (not the author of any of the three). Reproductions ran before the
implementation was read. The full demo Playwright suite and the focused browser probes ran with
port 4173 free. All mutations ran in a copy at
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t57-verify` and were restored with
`cmp`. The checkout was not edited except this report; the uncommitted TASK-60 work in
`packages/session`, `shared-client`, `local` and `react` was not touched.

## Verdicts

| Task    | Verdict  | Summary                                                                                                                                                                                                              |
| ------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TASK-57 | **Pass** | All nine examples show their plugin panel and phone sheet, each exercised action commits exactly one transaction, the split views keep separate registrations and selections, and TASK-54's table board still works. |
| TASK-58 | **Pass** | Workshop `+1`/`-1` and Flow `out →` accessible names agree with the visible labels; the strict axe scans pass.                                                                                                       |
| TASK-59 | **Pass** | Department and person desktop/phone panels exist, use the writable field paths, keep focus across composition and remote changes, measure >= 44 CSS px on phone, and do not fake department nesting.                 |

Overall: **Pass**, with the contract/test observations below. No new user-facing defect was found.

## TASK-57 evidence

- Full demo suite: `npm run e2e -w @blanco/demo -- --timeout=20000 --output=/tmp/t57-verify-results`
  passed **145 tests in 1.2 minutes**.
- Focused browser gate:
  `npx playwright test e2e/example-plugin-ui.test.ts e2e/a11y.test.ts --reporter=line --timeout=20000 --output=/tmp/t57-focused`
  passed **27 tests in 22.0 s**. This includes the 18 per-example desktop/phone workflows (nine
  examples), the split-view registration/disposal test, the core/unknown inspector fallback and
  the Sequence native export.
- Each workflow found its plugin control in the real catalog board, used the desktop inspector or
  the 390 × 844 phone dialog, and asserted the backend write counter increased by exactly one. The
  settled scene was checked and the board was reopened.
- The split-view test checks two `blanco.org` registrations, two independent selections, closing
  the right pane, and reopening it without disturbing the left inspector.
- The axe scans are the project's WCAG 2.1 A/AA tags and assert `violations == []`. A grep found no
  `disableRules`, `runOnly` or custom rule override in `apps/demo` or the plugins.
- TASK-54 table board: the five `e2e/table.test.ts` cases and the two ER table example-workflow
  cases passed in the full suite.

## TASK-58 evidence

- `plugins/workshop/src/workshop-ui.test.tsx` asserts the accessible names
  `+1, vote for Offline checklist` and `-1, retract vote for Offline checklist`, while the visible
  text remains `+1` and `-1`.
- `plugins/flow/src/flow-ui.test.tsx` asserts `Out, connect from Revise content` with visible
  `out →`.
- A scratch browser probe at 390 × 844 confirmed the Workshop names on the desktop surface and the
  Flow output button (`Out, connect from Revise route`, visible `out →`) at 90.5 × 44 CSS px.
- The full a11y gate and the two example-workflow axe scans pass; reverting either label produces
  `label-content-name-mismatch` below.

## TASK-59 evidence

- `npx vitest run plugins/org plugins/workshop plugins/flow apps/demo/src --no-color` passed
  **12 files and 71 tests**.
- `npx vitest run plugins/org/src/org-ui.test.tsx -t 'TASK-59' --no-color` passed 5 tests:
  department and person panels on both surfaces, independent bound fields, one transaction per
  accepted edit, rule refusal, focused input identity across composition and a remote update, and
  diagram selection without a transaction.
- `plugins/org/src/rules/rules.test.ts -t 'raw managerId'` confirms the command-only manager field
  still rejects a raw `field.set`.
- A scratch Playwright probe at 390 × 844 opened the real Org example, selected `engineering` and
  `morgan`, and verified:
  - both panels appear in the phone sheet;
  - every input, button and select in each sheet measures at least 44 × 44 CSS px;
  - the department sheet has no parent-department field and the department's `parentId` stays null;
  - editing the department name commits one transaction;
  - assigning Platform Lead to Morgan commits one transaction and updates the position's
    `personId`;
  - axe scans of both phone sheets report no violations.
- The person panel uses `core.field.set` on the writable `personId` field, not the command-only
  `managerId`. `managerId` remains protected by the existing reparent command and the rules test.
- Focus and composition behaviour is covered in jsdom by the unit tests; the browser probe did not
  create a second shared session for a real remote update.

## Mutations

Each ran in the scratch copy and was restored.

| Task    | Mutation                                                           | Failing regression                                                          |
| ------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| TASK-57 | Remove the Org presentation plugin from the demo plugin list.      | Org desktop workflow cannot find `Change manager` in the inspector.         |
| TASK-58 | Restore Workshop's old `Vote for …` / `Retract vote for …` labels. | Workshop desktop example axe scan reports `label-content-name-mismatch`.    |
| TASK-58 | Restore Flow's old `Connect from …` label.                         | Flow desktop example axe scan reports `label-content-name-mismatch`.        |
| TASK-59 | Remove the department and person panel registrations.              | Four TASK-59 panel tests fail (one surface test still passes, as expected). |
| TASK-59 | Mark `managerId` writable instead of command-only.                 | `hard rule 10: raw managerId write is command-only` fails.                  |
| TASK-54 | Remove the Table presentation plugin from the demo plugin list.    | ER tables desktop example cannot find `Add field`.                          |

## Findings and observations

- **TASK57-10 (Low, test/claim scope).** The per-example browser test counts backend writes, not
  the command kind. Eight examples exercise a domain command; Sequence's `Move right` is a direct
  `session.submit` of `node.place` from TASK-53 (the plugin exposes no `CommandDefinition` for it)
  and still commits exactly one transaction. The TASK-57 report's phrase "completed a domain edit"
  is therefore broader than the test. This is not a user-facing failure and the demo wiring cannot
  change it without a plugin command.
- **TASK57-11 (Low, contract gap).** U-01 and the Org rules have no department parent or
  department-head field/command. The panel correctly omits both and does not use scene `parentId`
  as fake nesting. A contract ruling is still needed before those fields can appear.
- **TASK57-12 (Low, contract gap).** The person panel stores Title as the draft extra text key
  `texts.title`; there is no dedicated person-title declaration. The shape accepts it as opaque
  text, but the storage key is not settled.
- **TASK57-13 (Low, contract gap).** Person-position assignment uses the writable `personId` path
  through `core.field.set`; there is no domain command for an atomic transfer between two occupied
  positions. The panel guards against a changed holder before submitting, but the transfer
  semantics remain undrafted.
- **Axe scope note.** The gate runs WCAG 2.1 A/AA rules (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`)
  with no rule disabled. It is not an all-rules or WCAG 2.2 run; that is the project's existing
  gate, not a TASK-57/58 regression.

## Checks

| Command                                                                                                     | Result                       |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `npm run e2e -w @blanco/demo -- --timeout=20000 --output=/tmp/t57-verify-results`                           | 145 passed (1.2 m).          |
| `npx playwright test e2e/example-plugin-ui.test.ts e2e/a11y.test.ts --reporter=line --timeout=20000`        | 27 passed (22.0 s).          |
| `npx vitest run plugins/org plugins/workshop plugins/flow apps/demo/src --no-color`                         | 12 files, 71 tests passed.   |
| `npm run typecheck -w @blanco/demo -w @blanco/plugin-org -w @blanco/plugin-workshop -w @blanco/plugin-flow` | All exited 0.                |
| `npx eslint apps/demo plugins/org plugins/workshop plugins/flow --max-warnings 0`                           | Exit 0.                      |
| `npx prettier --check apps/demo plugins/org plugins/workshop plugins/flow`                                  | All matched files formatted. |

## Not verified

- Physical devices, hardware touch and native IME composition; the phone work ran in Chromium
  emulation at 390 × 844.
- A real second shared session for Org remote updates; focus/composition across a remote update is
  covered by the Org jsdom tests.
- The all-rules/WCAG 2.2 axe variants, which the project gate does not run.
- TASK-60's uncommitted session/shared-client/local/react work, left untouched.
