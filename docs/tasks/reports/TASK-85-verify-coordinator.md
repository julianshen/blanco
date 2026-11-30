# TASK-85 verification (coordinator)

Verdict: verified. OpenCode was running TASK-81, so the coordinator verified.

Clean copy at `4d5aa51` plus the TASK-85 files: `npm run check` (106 files, 1274 tests),
`npm run e2e:shared` (27 passed), `npm run e2e` (183 passed, including the three `sections` cases),
`npm run e2e:offline` (3 passed), all exit 0.

Existing tests: `object-list.test.tsx` now reads each row's `aria-label` instead of its text,
because rows also carry position and action text; the expected names are unchanged.
`create-editor.test.ts` adds the new `presentation: null` view field. Neither is a weakening. The
new public `PresentationCursor` uses only `Id` and `ViewState`.

Screenshots reviewed against `docs/design/screens.md` `board.sections`: sections grouped by board
position with each row's position and action; phone present mode with "Section n of m",
Previous, Next and Exit; the search popover now clear of Export and Import (the TASK-84 polish
item). They are in `/private/tmp/blanco-task85-evidence/` and are not kept in the repository.

| Mutation                                       | Result                                    |
| ---------------------------------------------- | ----------------------------------------- |
| Sections ordered by id only, ignoring position | 2 of 4 `sections.test.ts` unit cases fail |
| Exit keeps the presented camera                | a sections browser case fails             |

Physical devices are not verified.
