# TASK-84 verification (coordinator)

Verdict: verified, with one polish follow-up. OpenCode was running TASK-81, so the coordinator
verified.

Clean copy at `27d6627` plus the TASK-84 files: `npm run check` (105 files, 1270 tests),
`npm run e2e:shared` (27 passed), `npm run e2e` (180 passed, including both `search` cases),
`npm run e2e:offline` (3 passed), all exit 0.

Tab order: "Your boards" stays first and Search follows the board title (WCAG 2.4.3). The only
change to an existing test inserts the Search stop into `stage.test.ts`'s expected Tab sequence;
no other step changed.

| Mutation                                    | Result                                  |
| ------------------------------------------- | --------------------------------------- |
| Matching becomes case- and accent-sensitive | 2 of 4 `search.test.ts` unit cases fail |
| Back restores selection but not the camera  | both search browser cases fail          |

Polish follow-up: on the desktop local board the search popover's top edge sits below the
Export and Import controls, which show through cut off behind it
(`/private/tmp/blanco-task84-evidence/desktop-search.png`). Physical devices are not verified.
