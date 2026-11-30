# TASK-59 Org panels

## Files

- `plugins/org/src/index.ts` registers the department and person panels for desktop and phone.
- `plugins/org/src/record-inspectors.tsx` implements bound text fields and position assignment.
- `plugins/org/src/org-surface.tsx` makes departments and people selectable in the Org diagram.
- `plugins/org/src/styles.ts` applies the shared minimum target token in both dimensions.
- `plugins/org/src/org-ui.test.tsx` exercises both panel surfaces and diagram selection.
- `docs/tasks/reports/TASK-59-codex.md` records results and contract gaps.

## Exports

- `OrgDepartmentInspector` edits the selected department's bound Name. The presentation registry
  exposes it as `blanco.org.department-details`.
- `OrgPersonInspector` binds Name and Title independently and changes a position's existing
  `personId` through `core.field.set`. The presentation registry exposes it as
  `blanco.org.person-details`.
- Both components are internal to the Org package entry point.

## Commands

The first run added five tests before changing production code.

```text
$ npx --no-install vitest run plugins/org/src/org-ui.test.tsx -t TASK-59 --no-color
AssertionError: expected [] to have a length of 1 but got +0
Test Files  1 failed (1)
     Tests  5 failed | 1 skipped (6)
```

The four panel tests failed because the panels were unregistered. The diagram test failed because
the Engineering department had no selection button.

```text
$ npx --no-install vitest run plugins/org --no-color
Test Files  3 passed (3)
     Tests  22 passed (22)

$ npm run typecheck -w @blanco/plugin-org
> @blanco/plugin-org@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json

$ npx --no-install eslint plugins/org --max-warnings 0
(exit 0, no output)

$ npx --no-install prettier --check plugins/org docs/tasks/reports/TASK-59-codex.md
Checking formatting...
All matched files use Prettier code style!

$ git diff --check -- plugins/org
(exit 0, no output)
```

Both surfaces preserve the focused input and the composing text during a remote change. Each
accepted Name, Title, assignment and unassignment edit asserts one transaction. The department
panel shows the rule's refusal when the name is cleared, and the person panel shows the refusal
when the chosen position is locked. The diagram probe checks that selection creates no transaction.

## Guesses

- `[draft]` Person Title uses optional named text at `texts.title`. Legacy records without a
  title display an empty field. A dedicated person-title declaration would settle the storage key.
- The panel offers vacant positions to assign and lists each current assignment separately. This
  preserves U-01's multiple-position model and the current position-holder edit path. A domain
  command would be needed to define an atomic transfer between occupied positions.

## Contract problems

- Department nesting has no domain field or command. Per the coordinator's ruling, the department
  panel omits the parent field and does not use the scene hierarchy for department nesting.
- U-01 and the Org rules provide no department-head field or command. The department panel shows
  Name only.

## New strings

- Panel headings and diagram groups: “Department details”, “Person details”, “Departments”,
  “People”.
- Assignment controls: “Assigned positions”, “Assign position”, “Choose a position”, “Unassign”,
  and the accessible name “Unassign {position title}”.
- Assignment feedback: “The position holder changed. Choose a position again.” The panel also
  reuses “The position is unavailable”, “Unassigned”, “Name” and “Title”.

## Not verified

- The scoped tests simulate composition in jsdom. The TASK-57 browser round still covers opening
  the panels on the real demo page, measuring 44 × 44 CSS px targets in the phone layout, and
  exercising input with a native IME.
