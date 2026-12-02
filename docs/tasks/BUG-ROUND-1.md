# Bug round 1: make the core fully functional (owner, 2026-12-02)

The owner ruled on 2026-12-02: make Blanco fully functional before more visual polish. A hands-on
review (Playwright, Chromium, 1440 × 900 and 390 × 844, build `5245901`) scored it 4/10 and found
the bugs below. TASK-124b and TASK-125 (visual polish) wait until this round passes a second
hands-on review.

Rule for every fix in this round: **the regression test drives real pointer and keyboard input
in the browser** (Playwright mouse, keyboard and touch on the rendered canvas), the way a person
uses the app, not editor commands. Show it fails on the base build before the fix. Our existing
suites passed while these bugs were present because they exercised commands, not gestures.

| Task     | Bugs                                                                                                                                                                                                                                                                                 | Agent       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| TASK-126 | Connectors: do not attach to objects, do not follow moves, cannot be clicked, "Connect to…" leaves a stub, no arrowhead                                                                                                                                                              | Codex       |
| TASK-127 | Desktop Text tool creates nothing; no resize or rotate handles; toolbar inserts land on top of objects; new section 800 × 600 with no title                                                                                                                                          | OpenCode    |
| TASK-128 | Export fidelity: rectangles black in SVG and PNG (`<rect>` has no `fill`), `core.section` has no vector exporter, raw IDs in messages, z-order, PNG download                                                                                                                         | Codex       |
| TASK-129 | Move to frame: outline and canvas disagree; panel collisions (selection bar under inspector, Back chips over toolbar and inspector); outline and search disable each other; outline toggle; keyboard: Tab or arrows to objects, Cmd/Ctrl+A selects all objects, a "?" shortcut sheet | OpenCode    |
| Review   | A fresh hands-on reviewer repeats the same tasks on the new build                                                                                                                                                                                                                    | coordinator |
