# TASK-139: chrome polish (polish round 2; R-29, review 5 P5, P10, P12, P14, P16–P18, P21, P22, P24)

Read `docs/tasks/README.md` (pull request flow) and `docs/tasks/POLISH-ROUND-2.md`. Steps and
screenshot numbers for each item are in `docs/tasks/reports/REVIEW-5-hands-on.md`. Base:
`origin/main`. Branch: `task/139`.

Write only in `packages/react` (search, outline, selection bar, menus, inspector, phone sheets,
shortcut sheet), `apps/demo` (home page, export dialog) and their tests. Do not touch:

- camera, paste or placement (TASK-136);
- insert tools (TASK-137);
- `packages/konva`, `packages/export`.

Read colours and sizes from `@blanco/theme`. Never check out, restore or stash a file you did not
change.

## Work (build `5c4f076`, 1440 × 900 and 390 × 844)

1. **P5 Search.**
   - Enter goes to the next match, and Shift+Enter goes to the previous one. Neither edits.
   - The result bar shows "n of N".
   - Escape closes the result bar, and so does any canvas action after it. The bar never covers
     the current match.
2. **P10.** The lock icon in a locked object's selection bar works as an Unlock button, with an
   accessible name and a tooltip. If you do not make it a button, it must not look like one.
3. **P12.** Disabled menu items and the disabled Redo use the disabled style that the Fit menu
   already uses. That style comes from tokens: muted ink, no hover and `aria-disabled`.
4. **P14 Inspector.**
   - Every label uses the same case (sentence case, per `design-system.md`).
   - Check marks stay inside their chips.
   - There are no duplicate swatches.
   - Freehand hides the empty "Points" field.
   - Text alignment uses a segmented control (left, centre, right), not a free text box.
5. **P16.** Every item in the More menu has an icon, or none does.
6. **P17.** The outline names a connector by its endpoints ("Idea → Plan"). The ↰ buttons have an
   accessible name and a tooltip.
7. **P18.** The "Back to outline" chip is placed where it covers no object. Use the same rule as
   the search result bar.
8. **P21 Phone.**
   - The empty-state text sits at least 16 px (a `space` token) below the top bar.
   - In the Actions sheet, "Details" is a real row.
   - Delete uses the destructive style.
9. **P22 Home page.**
   - "Your boards" comes before the example cards.
   - Rename "Clear" to "Delete board…", with a confirmation. Use the Copy table in
     `design-system.md`.
10. **P24.** The shortcut sheet lists Fit, Zoom to 100%, Frame and every key the board handles.
    Generate the list from the keymap itself, so it cannot drift.
11. **TASK-133b leftovers.** In phone More tools, the Undo tile does not touch "Snap to grid", and
    a disabled Redo keeps its tile fill.
12. **Copy.**
    - Export's close button is labelled "Close".
    - An imported board keeps the source board's title (review 5, 080).

## Tests (cite IDs; each fails on `5c4f076`, so say so)

Write browser tests in `apps/demo/e2e/chrome-polish-*.test.ts` that drive real keyboard, mouse
and touch input:

- Search: Enter, Enter, then Shift+Enter visits matches 1, 2, then 1, and nothing goes into edit
  mode. "n of N" is correct. Escape removes the bar.
- The lock button unlocks.
- Disabled Redo has `aria-disabled` and the computed disabled colour.
- The shortcut sheet contains every key in the keymap (compare the sheet against the keymap).
- Phone: the Actions sheet's Delete has the destructive colour. The Undo tile and the Snap row
  have a gap of at least 8 px.
- Home: "Your boards" is above the first example card.

Mutations, each of which must fail:

- Enter edits again.
- Drop a key from the sheet.
- Remove the disabled style.

## Gate and evidence

Run `VITEST_MAX_WORKERS=3 npm run check` and the three browser suites on friday.

Take desktop and phone screenshots, before and after, of:

- search with "n of N";
- the inspector for a sticky, a text object and a freehand stroke;
- the shortcut sheet;
- the phone Actions sheet;
- phone More tools;
- the home page.

Report: `docs/tasks/reports/TASK-139-antigravity.md`. Commit to `task/139`, push only that
branch, and tell the coordinator the head commit.
