# TASK-165: Phone sheets and small visual fixes (R5-C)

Polish round 5, findings F4 and F6–F8 of hands-on review 8 (`reports/REVIEW-8-hands-on.md`), plus a follow-up from #38. The review ran WebKit with the iPhone 15 preset (393 × 659, Safari's visible area) and desktop at 1440 × 900.

- **Base:** `main` at `42de27f`. **Branch:** `task/165`. **Report:** `docs/tasks/reports/TASK-165-<agent>.md`.

## What to do

1. **F4, Export footer.** At 393 × 659 the Export dialog (`apps/demo/src/export-dialog.tsx`) is 37 px taller than the screen. Close, Copy and Download are only reachable by scrolling. Keep those buttons visible at all times:
   - the dialog body scrolls;
   - the footer stays fixed inside the dialog;
   - the dialog fits inside the visible area at 390 × 844 and at 393 × 659.
2. **F6, "Actions" button.** On the phone selection bar, "Actions" (`packages/react/src/phone-toolbar.tsx:1334`) is a plain `<button>`. It has a larger font and a white fill, unlike Edit, Size and Link. Render it with the same component and styles as its neighbours. Keep its accessible name, "More selection actions".
3. **F7, offline status.** On the desktop Kanban example, the "Preparing offline use…" status (`apps/demo/src/offline-status.tsx`, rendered at `apps/demo/src/index.tsx:641`) shows above the header at y ≈ 10. Keep it clear of the header and the board identity group on every board view, including examples. It must stay a polite status for screen readers.
4. **F8, Pen style sizes.** In the Pen style popover (desktop `pen-panel.tsx`) and the phone pen panel, "Thick" wraps onto a row of its own. Lay out Thin, Medium and Thick on one row at 390 px and at desktop width.
5. **#38 follow-up, phone Pen style.** The phone Pen style panel (`phone-toolbar.tsx:1094`) is `role="region"`. Bring it in line with the desktop one:
   - `role="dialog"` with the label "Pen style options";
   - the Pen style button gets `aria-haspopup="dialog"` and `aria-expanded`;
   - Esc closes the panel and returns focus to the button.

F5 (Size focusing the X field) waits for the owner's iPhone check. Leave it alone.

## Tests

Write browser tests. Each must fail on `42de27f`, and the behaviour ones must be mutation-tested.

- Export at 390 × 844 and at 393 × 659 with touch: Close, Copy and Download are inside the viewport without scrolling, and the dialog body still scrolls to its last option.
- The phone "Actions" button's computed font size, background and height match "Link".
- Desktop Kanban example at 1440 × 900: the offline status rectangle doesn't intersect the header group's rectangle.
- Thin, Medium and Thick share one row (same `top`) at 390 px and at 1440 px.
- Phone Pen style: the dialog role and label, `aria-expanded` flips, and Esc closes the panel and returns focus.

## Evidence

- Screenshots before and after: phone (390 × 844) Export, the selection bar, and Pen style; desktop (1440 × 900) the Kanban example and Pen style.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t165a`, and delete only that. Put the tested SHA at the top of each log.
- State plainly that a real phone is not verified.

## Rules

- The files named above, their styles and their tests. Don't touch `quick-add.tsx` (TASK-163) or phone placement code (TASK-164).
- Strings come from the Copy table in `docs/design/design-system.md`. Colours and sizes come only from `@blanco/theme`. The hard rules in `CLAUDE.md` apply.
- Commit on `task/165` only, and never push.

Reply `DONE task/165 <sha>` or `PARTIAL task/165 <sha>`.
