# TASK-115 phone layout

Implemented R-28, G-31 and the phone portion of G-32, following guide pp. 8–9 and product p. 8. The phone header has the board outline, a truncating title, the save chip, the board's primary action and Board actions. Search and other board functions stay reachable through the outline, Board actions or More tools.

- The dock reserves four slots. Comment occupies the third where available. The Sticky slot stays visible and disabled on read-only boards. Fit sits above the dock. The first slot retains the existing Select/Pan toggle, and Hand is also available in More tools.
- More tools groups the creation controls, image and host-supplied plugin entries, and View. G-06 is pending, so View shows Dots and explains why Lines, None and Snap to grid are disabled.
- A sticky is created at the tap location. The existing inspector text binding stays mounted while the visual viewport changes. Done closes the editor and leaves the new note selected.
- Pen closes More tools, previews the stroke, commits on release and exits through Done. Two-finger gestures navigate even in Pen mode. The selection bar uses existing editor commands for Edit, Move to frame, Duplicate, Lock, Delete and “Connect to…”.
- The phone layout also applies at 844 × 390. Dock and sheet positioning use the safe-area insets and the visual viewport.

## Browser evidence

The nine new cases cover the five requested viewport sizes, 44 px targets and nonoverlapping header and dock geometry, fixed slots with and without Comment, Pen Done and touch navigation, sticky placement with active IME, and moving a selected object into a frame without dragging. They cite R-28, G-31, G-32, Q-02, Q-05, product p. 8 and hard rule 7.

Screenshots are in `/private/tmp/blanco-task115-evidence/`.

| File                     | State                                           |
| ------------------------ | ----------------------------------------------- |
| `phone-390-navigate.png` | 390 × 844 navigation                            |
| `phone-390-editing.png`  | Sticky editor above the simulated keyboard area |
| `phone-390-more.png`     | 390 × 844 More tools                            |
| `phone-844-navigate.png` | 844 × 390 short landscape navigation            |

Chromium emulated touch and the visual viewport. Physical devices, OS keyboard behavior and physical safe areas remain unverified.

## Verification

The disposable browser copy used `5f639be` plus the TASK-115 implementation, feature map and browser test changes listed below. All TASK-114 work was excluded, including its board and contract edits and its selection-bar browser test. The demo used ports 4385 and 4386 for default and offline. Shared test servers used dynamically allocated ports.

| Command                                                  | Result     |
| -------------------------------------------------------- | ---------- |
| `npm run e2e -w apps/demo`                               | 218 passed |
| `npm run e2e:shared -w apps/demo`                        | 31 passed  |
| `npm run e2e:offline -w apps/demo`                       | 4 passed   |
| `npm run e2e -w apps/demo -- phone-layout-guide.test.ts` | 9 passed   |

`VITEST_MAX_WORKERS=3 npm run check` passed Prettier, lint and typechecking with the task's listed files. Vitest reported 1,399 passed and two failed, both assertions for the previous phone layout.

- `packages/react/src/inspector-phone.test.tsx` expects Text and Insert in the dock. TASK-115 puts them in More tools.
- `packages/react/src/phone.test.tsx` expects Sticky to disappear on lease loss and for viewers. TASK-115 keeps its slot and disables the control.

Both files are outside the brief's write list. I changed neither in the working tree. With just those assertion updates in the disposable copy, both targeted files passed (8 tests) and `VITEST_MAX_WORKERS=3 npm run check` passed (127 files, 1,401 tests). A concurrent working-tree edit later removed Text and Insert from the dock-label test. That edit was absent from both verification copies.

In a disposable copy, the new Pen test first failed on the old UI because it could not find the More tools dialog. The reader check also failed before the fixed Sticky slot because the control was missing. Two independent mutations then failed on the final layout.

| Mutation                                                                  | Command                                                                      | Observed failure                                                                    |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Collapse the local dock to three columns and put More in the third column | `npm run e2e -w apps/demo -- phone-layout-guide.test.ts -g 'hiding Comment'` | Exit 1, one failed. Slot width was 116 px locally versus 86 px on the shared board. |
| Remove the Pen Done toolbar                                               | `npm run e2e -w apps/demo -- phone-layout-guide.test.ts -g 'Pen exits'`      | Exit 1, one failed. Timed out waiting for Done in the Pen tools toolbar.            |

The separate collaboration performance benchmark still uses the former exact `More` dialog name in `tools/perf/collaboration.perf.ts`. Its selector needs to follow `More tools`. That benchmark sits outside the task's write list and the three browser suites above.

## File list

- `.claude/feature-map.yaml`
- `apps/demo/e2e/domain-cases-reopen.test.ts`
- `apps/demo/e2e/drag-alternatives.test.ts`
- `apps/demo/e2e/header-rebuild.test.ts`
- `apps/demo/e2e/inspector-card.test.ts`
- `apps/demo/e2e/phone-layout-guide.test.ts`
- `apps/demo/e2e/phone.test.ts`
- `apps/demo/e2e/shared-activity.test.ts`
- `apps/demo/e2e/shared-comments.test.ts`
- `apps/demo/e2e/shared-server.test.ts`
- `apps/demo/e2e/shared-versions.test.ts`
- `apps/demo/e2e/split-views.test.ts`
- `apps/demo/e2e/table.test.ts`
- `apps/demo/src/board-views.tsx`
- `apps/demo/src/example-view.tsx`
- `apps/demo/src/index.tsx`
- `apps/demo/src/phone.css`
- `apps/demo/src/shared-board.tsx`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/chrome-styles.ts`
- `packages/react/src/phone-interaction.ts`
- `packages/react/src/phone-layout.ts`
- `packages/react/src/phone-sheet.tsx`
- `packages/react/src/phone-styles.ts`
- `packages/react/src/phone-toolbar.tsx`
- `packages/react/src/phone-touch.ts`
- `docs/tasks/reports/TASK-115-codex.md`
