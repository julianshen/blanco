# TASK-106: record the UI direction and add its tokens (R-14, R-16, new R-27)

On 2026-12-02 the owner reviewed the UI direction (design canvas "Blanco UI direction", summarised
below) and approved:

- **A.** A single-row desktop header: logo, product name, board title (rename in place) and the
  role chip on the left; save-state chip, avatar stack, Search and Comments icon buttons, a `More`
  (⋯) overflow menu and the filled Share button on the right. The overflow menu holds Versions,
  Activity, Sections, Board links, Export PNG or SVG, and Save editable file.
- **B.** Radix primitives in `packages/react` for menus, popovers, tooltips and dialogs, styled
  from `@blanco/theme` (built in TASK-107).
- **C.** UI font: Inter for Latin, Noto Sans TC for Traditional Chinese, self-hosted (built in
  TASK-108). The canvas object font is unchanged for now.

Icon set (decision D) is still open; do not add an icon dependency.

## Work

1. `docs/design/tokens.json` (all `source: proposed`, colour values measured from the mockups stay
   unchanged), then run `node tools/design/generate-theme.mjs`:
   - `shadow.raised` `0 1px 3px rgba(41,39,53,0.08)`, `shadow.float`
     `0 4px 16px rgba(41,39,53,0.10)`, `shadow.overlay` `0 12px 32px rgba(41,39,53,0.16)`; each is
     used together with a 1 px `border.subtle` ring;
   - `radius.xl` 16 (phone sheet and phone tool bar);
   - `action.ghostHover` `#eeeef3` (hover and pressed fill for ghost and icon buttons);
   - `icon.size` 20, `icon.stroke` 1.75;
   - `canvas.dot` `#d4d2df`, 1 px every 20 px (decoration; record that it is exempt from the
     3:1 graphic check and why, Q-01 "neutral dotted workspace");
   - `font.ui`: `"Inter", "Noto Sans TC", -apple-system, BlinkMacSystemFont, "Segoe UI",
"PingFang TC", sans-serif`.
     Extend the generator and its test if a new group (shadow, font) needs it. Add contrast pairs
     for any new text or graphic colour that needs one.
2. `docs/design/design-system.md`: update Layout "Shell" (the single-row header above, floating
   tool rail, floating zoom and undo pill bottom-left, inspector as a floating card), Components
   (button hierarchy: one primary per surface, secondary = sunken fill without outline, ghost,
   icon 32 desktop and 44 touch with tooltip, danger = danger-subtle fill; status chips said once:
   "Syncing" replaces the pending chip text, "Your access changed" is a one-time canvas banner),
   an Elevation section, and Typography (font family as above; record the offline and export
   constraints still apply and that TASK-108 verifies them). Mark each change proposed with the
   owner's 2026-12-02 approval.
3. `docs/design/screens.md` `board.header`: the overflow menu contents and where each moved item
   now lives.
4. `docs/specs/revisions.md`: add `R-27 UI chrome refresh`, status `accepted` for A, B and C
   (owner, 2026-12-02), icon set open; cross-reference R-14 and R-16.

Write only those files, `packages/theme/src` (generated), and `tools/design` if the generator or
its tests need it. No component code. Never check out, restore or stash any file.

## Report

`docs/tasks/reports/TASK-106-codex.md`, Prettier-formatted; `VITEST_MAX_WORKERS=3 npm run check`.
