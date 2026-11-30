# TASK-62 Workshop and Flow panels

## Files

- `plugins/flow/src/index.ts` registers the lane desktop panel and phone sheet.
- `plugins/flow/src/inspector.tsx` supplies lane title editing, a read-only role and steps.
- `plugins/flow/src/flow-surface.tsx` makes lane headings keyboard-selectable.
- `plugins/flow/src/styles.ts` applies the shared minimum target size in both dimensions.
- `plugins/flow/src/flow-ui.test.tsx` verifies both panel surfaces and lane selection.
- `plugins/workshop/src/index.ts` registers theme and candidate panels on both surfaces.
- `plugins/workshop/src/inspector.tsx` supplies theme title editing, candidate details and shared
  vote controls for candidates and stickies.
- `plugins/workshop/src/workshop-surface.tsx` adds theme and candidate selection controls.
- `plugins/workshop/src/styles.ts` applies the shared minimum target size in both dimensions.
- `plugins/workshop/src/workshop-ui.test.tsx` verifies both panel surfaces, selection and stale vote
  review.
- `docs/tasks/reports/TASK-62-codex.md` records checks and contract gaps.

## Exports

- Internal `FlowLaneInspector` serves `blanco.flow.lane-details` in the presentation registry.
- Internal `WorkshopThemeInspector` serves `blanco.workshop.theme-panel`.
- Internal `WorkshopCandidateInspector` serves `blanco.workshop.candidate-panel`. It shows the
  candidate's linked round and idea and submits votes through `blanco.workshop.vote`.

## Commands

The eight original probes ran before production edits.

```text
$ npx --no-install vitest run plugins/flow plugins/workshop -t TASK-62 --no-color
AssertionError: expected [] to have a length of 1 but got +0
Test Files  2 failed | 4 skipped (6)
     Tests  8 failed | 46 skipped (54)
```

The six panel probes failed on missing registry entries. The two diagram probes failed on
missing selection buttons. During the vote-control extraction, a separate test of changing
rounds failed because the stale review lost its alert. The final test asserts the review
explains the change and submits no transaction.

```text
$ npx --no-install vitest run plugins/workshop/src/workshop-ui.test.tsx -t 'switch to a different' --no-color
TestingLibraryElementError: Unable to find an accessible element with the role "alert"
Tests  1 failed | 7 skipped (8)

$ npx --no-install vitest run plugins/workshop plugins/flow --no-color
Test Files  6 passed (6)
     Tests  55 passed (55)

$ npm run typecheck -w @blanco/plugin-workshop -w @blanco/plugin-flow
> @blanco/plugin-flow@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
(exit 0 for both workspaces)

$ npx --no-install eslint plugins/workshop plugins/flow --max-warnings 0
(exit 0, no output)

$ npx --no-install prettier --check plugins/workshop plugins/flow docs/tasks/reports/TASK-62-codex.md
Checking formatting...
All matched files use Prettier code style!

$ git diff --check -- plugins/workshop plugins/flow
(exit 0, no output)
```

Theme and lane probes preserve the focused input and composing text through a
remote placement. Composition commits one `text.replaceIf`; clearing a required title shows the
domain validation reason. Candidate probes keep the linked round and idea read-only and vote
through the existing command for the selected candidate's round. Phone voting submits only after
confirmation. An expired deadline is displayed as a domain refusal.

## Guesses

- The brief labels Workshop U-08, while the cited product source identifies Workshop as U-02
  (product p15). The implementation uses the existing U-02 Workshop rules.
- Theme and lane membership lists display the existing references in scene order. Membership
  remains editable through the existing Idea and Step panels.

## Contract problems

- Flow has no lane-level command to change `responsibleRole` together with every attached
  step. `blanco.flow.setLane` updates one step. The lane panel displays the role read-only.
- Workshop has no candidate reassignment command for `roundId` or `ideaId`. The candidate panel
  displays the links read-only, and facilitator eligibility changes use the existing round panel.
  Vote counts are command-only and the panel changes them through the existing vote command.
- Theme membership is held on each sticky's `themeId`. There is no theme-level bulk reassignment
  command. The theme panel displays membership and edits the existing named title field.

## New strings

- Panel titles “Theme details”, “Candidate details”, and “Lane details”.
- Theme empty state “No ideas in this theme”.
- Candidate selector “Candidate details” with the accessible name “Candidate details for
  {idea}”.
- Candidate feedback “Idea unavailable”, “Round unavailable”, and “The voting candidate is
  unavailable”.
- Lane membership heading “Steps”. Title, responsible role, ideas, voting controls and existing
  empty-state labels reuse existing wording.

## Not verified

- The scoped run uses jsdom. Browser placement, actual 44 × 44 CSS px phone targets and native
  IME behavior remain for verification. The new controls use the shared minimum width and height
  token.
- The Workshop board's inline candidate selectors follow its existing active-round presentation.
  Other candidate records can use the same registered panels when selected by a host.
