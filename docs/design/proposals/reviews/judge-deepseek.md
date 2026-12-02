# Blanco Design Guideline v2 — blind judging verdict

## Method and scope

Read, in this order: `docs/design/proposals/BRIEF.md`; the two entries (`guideline-X.md`,
`guideline-Y.md`); the current screenshots the entries cite (`empty-board-1100.png`,
`notification-undo-1100.png`, `notification-undo-390.png`, `kanban-inspector.png`,
`outline-1440.png` from TASK-119 and TASK-122, `grid-lines-1100.png`, `phone-more-390.png`,
`layout-tablet-800.png`, `color-sticky-dark.png`, `color-custom-desktop.png`, `fill-menu.png`,
`sticky-wrap-1100.png`); and for fact-checking only, `docs/design/tokens.json`,
`docs/design/design-system.md`, `docs/design/guide/whiteboard-ui-guide.txt`,
`docs/specs/revisions.md`, `.claude/feature-map.yaml`, `tools/design/generate-theme.mjs`,
`tools/design/contrast.test.js`, plus existence checks on every file either entry names.
No other file in `docs/design/proposals/` was opened. I did not try to identify the authors.

Contrast ratios were recomputed with the WCAG 2.x sRGB relative-luminance formula. This was a
read-only review: I did not build or run the app, so **10,000-object performance, physical-device
IME/touch/safe-area behaviour, and actual render/export parity are assessed from the proposals
and the named implementation surfaces, not measured**. Those are stated as limits, not as
verified facts.

## Score table

Weights follow the requested scheme: visual ambition ×2, fit to the screenshots ×2, then
constraints, implementability, correctness, testability, risk ×1. Weighted total is out of 90
(9 weight units × max 10); the normalized 1–10 score is the weighted total ÷ 9.

| Criterion (weight)                             | X (1–10) | Y (1–10) | X weighted | Y weighted |
| ---------------------------------------------- | -------: | -------: | ---------: | ---------: |
| Visual ambition toward Miro/FigJam (×2)        |        8 |    **9** |         16 |         18 |
| Fit to what the screenshots show is wrong (×2) |        8 |    **9** |         16 |         18 |
| Respect for fixed constraints                  |    **9** |        8 |          9 |          8 |
| Implementability in this repo                  |        8 |        8 |          8 |          8 |
| Correctness (contrast/arithmetic)              |    **9** |        8 |          9 |          8 |
| Testability                                    |        7 |    **9** |          7 |          9 |
| Risk (10k perf, export, IME, phone)            |    **8** |        7 |          8 |          7 |
| **Weighted total (out of 90)**                 |          |          |     **73** |     **76** |
| **Normalized (out of 10)**                     |          |          |   **8.11** |   **8.44** |

**Winner: Y, narrowly.** Y wins the two double-weighted criteria. X is the safer, more
exhaustively engineered document and wins constraints, correctness and risk; Y wins because the
brief's purpose is Miro/FigJam visual quality and directly fixing the screenshots, and Y is
clearly stronger on both.

### Why these scores

- **Visual ambition.** X is polished and detailed but conventional: it keeps the purple tool
  underline, the green save pill and the purple local Export, and puts the frame title inside a
  title band. Y has a coherent thesis ("objects physical, chrome paper-thin", "purple means
  yours, now", "weight from size, not boldness"), outside frame titles, borderless shadowed
  stickies with a lift state, white-halo selection and dark inverse toasts. Y reads like a
  designed system; X reads like a very good spec.
- **Fit.** Both add handles, remove the sticky border, fix the empty-state modal, quiet the grid
  and borderless the phone tiles. Y additionally attacks the purple overuse, 600–700 weights,
  the admin-form inspector, the wireframe frame, the browser-default custom-colour/export
  controls and the phone Export inset. X is better on one exact screenshot bug: it explicitly
  collapses the empty-state prompt while a tool menu/sheet is open (`phone-more-390.png`), which
  Y implies through its zone rule but never says. X also has the stronger answer to the
  inspector-reopening complaint ("suppress for that board view"), whereas Y's main rule only
  suppresses for the same object and defers the session preference to §9.
- **Constraints.** X has no found WCAG/token violation and keeps every fixed value. Y probably
  fails 3:1 non-text contrast on the frame boundary (see factual errors) and does not mark an
  exemption, so it is one notch lower.
- **Implementability.** Every file either entry names exists: `packages/theme/src/tokens.ts`,
  `packages/konva/src/{painters,grid-layer,text-wrap,fill-style,stage,hit-test,presence-overlay}.ts`,
  `packages/export/src/{svg,png}.ts`,
  `packages/react/src/{selection-bar,canvas-editing,color-picker,board-chrome,panels,focus-targets,empty-board,notify,section-list,board-sections,sections-styles,phone-layout,phone-toolbar,phone-sheet,phone-styles,board-shortcuts,presence-ui,chrome-styles,connector-gesture,chrome-actions}.tsx/ts`,
  `packages/react/src/ui/{styles,button,menu,tooltip,popover,dialog}.tsx/ts`,
  `plugins/kanban/src/{inspector,styles,views}.tsx`, `apps/demo/src/{phone.css,board-files.tsx,index.tsx}`,
  `apps/demo/e2e`, `tools/design/{contrast.test.js,generate-theme.mjs}` and `packages/geometry`.
  Both are implementable. X's `shadow.sticky` is only a CSS string, so Konva needs invented
  blur/offset numbers; Y supplies both the CSS form and the Konva numeric form. Conversely Y's
  `rgba()` colour tokens break the current `contrast.test.js` six-digit-hex assertion and force
  a test change. Those roughly cancel.
- **Correctness.** X's arithmetic is faultless in every ratio checked. Y's is nearly faultless
  but has one real claim error (green sticky) and one screenshot-description error (frame).
- **Testability.** Y adds three concrete regression checks (font-weight rule, raw form-control
  ban, contrast-pair-per-new-colour) and maps feature IDs; X's gates are mostly manual. X's new
  `text.onCustomLight` text token is not given a `contrast.text` pair, so the existing
  "every text token is checked" test would fail as written.
- **Risk.** Neither proposes a 10,000-object strategy. Y's risk is higher: two-layer shadows on
  every sticky and image, screen-size frame titles, a new inverse palette, removal of the
  selected-tool underline (colour-only state), a large rework of inspector/selection bar, and
  the rgba-token test change. X is more conservative and lighter.

## X — three strongest ideas

1. **The arbitrary-fill contrast engine.** Composite opacity over the displayed backing, use the
   stronger of `text.primary` and `text.onPrimary` when it passes, and fall back to
   `text.onCustomLight` (`#000000`) for the narrow middle band; then reuse the same wrapping and
   contrast rules in canvas, DOM editing and SVG/PNG and add an opaque patch where the backing
   varies, including transparent export. This is the best answer in either entry to custom
   sticky colours and dark custom fills. The black fallback math is sound: where white fails,
   black is guaranteed to exceed 4.66:1.
2. **The placement/reservation algorithm (X §4, "Placement order").** Reserve safe insets, top
   groups, dock, History, Zoom/Fit and the open panel, measure after reflow, try above/below and
   opposite-side positions with 8 px clearance, scroll or constrain, and fall back to a single
   sheet/dialog rather than cover persistent controls. Combined with Q-04 tab order, focus
   return and "keep the selected object in unobstructed canvas", this is the most rigorous
   answer to the +/panel collision finding.
3. **Behavioural contracts for objects and connectors.** "Attachment wins over snap"; keep the
   old attachment until confirmation; crossings stay visually independent; moving a node
   reroutes while preserving attachment and manual bends; 24 px/44 px hit bands; a named port
   list when hit boxes overlap; one change across eligible objects is one undo; the selection
   bar must not steal keyboard focus. These are exactly the correctness details a paint-only
   guideline forgets.

## X — three biggest weaknesses

1. **It leaves the most visible "not Miro yet" cues in place.** The active tool keeps the purple
   underline; the local Export stays a filled purple button; the save state stays a green pill;
   the frame title stays inside a 36 cu band. Its first principle says "neutral chrome", but the
   execution does not remove the purple/green overuse the design review named, so it looks more
   like the current build than Y does.
2. **Testability is largely manual.** It names `contrast.test.js` only in the last step and adds
   no regression test for the weight hierarchy, raw browser controls, or custom-fill contrast.
   Worse, `color.text.onCustomLight` is added as a text token without a concrete background
   pair, so the current `contrast.test.js` "every text token is checked" assertion fails; the
   fallback is only checkable by a unit test the entry does not specify.
3. **The shadow/export path is underspecified and the 10k risk is unaddressed.** `shadow.sticky`
   is a CSS `box-shadow` string; Konva needs numeric blur/offset/opacity (in canvas units) and
   SVG needs a filter. X says "match content" in `svg.ts`/`png.ts` but never states the mapping,
   so export parity for the new paper shadow is left to the implementer. Like Y, it has no
   caching/virtualisation plan for 10,000 shadowed stickies.

## Y — three strongest ideas

1. **A real visual thesis with purple discipline.** "Objects are physical, chrome is
   paper-thin": borderless shadowed stickies with a drag lift, flat white frames with an
   outside 13/18 title, a one-ring/one-shadow chrome system, white-halo selection, and a single
   rule that purple means your selection/active tool/focus/one primary button. Removing the
   purple Export fill, the green save pill and the tool underline is the clearest, most
   Miro/FigJam-shaped move in either entry. The 400/500/600≥18 weight rule (with a test) directly
   answers the 600–700 finding.
2. **Dual shadow tokens and explicit export parity.** `shadow.sticky` (CSS/DOM/SVG
   `feDropShadow`) and `shadow.canvas.sticky` (Konva/PNG) with a separate drag-lift variant is
   the correct way to make a canvas shadow survive both renderers. The frame-title export rule
   ("1 unit border, 13/18 title at 100%") is a concrete, testable export statement.
3. **Enforceable testability and cross-surface consistency.** The font-weight check, the
   raw-`<input>/<select>`/fieldset ban, and "a contrast pair for every new colour" are real
   tests, not notes; the same command/swap order across desktop, tablet and phone and the fixed
   zone model make the guideline auditable. Every new contrast pair I recomputed is correct.

## Y — three biggest weaknesses

1. **A likely WCAG 2.2 AA failure on the frame boundary, plus one wrong contrast claim.** The
   new frame uses `border.default` `#d9d7e4` on `surface.canvas` `#f8f7fb` = **1.33:1** with no
   shadow (Y correctly notes the guide says frames flat). The frame edge is a meaningful
   grouping boundary (the title selects the frame; the interior starts a marquee), so 3:1 is
   required; Y adds no contrast pair and no Q-01 exemption. Separately, Y says
   `text.secondary` passes on green "4.5"; the exact ratio is **4.498:1** (see errors), so only
   yellow passes. The recommendation to use `text.primary` for the footer is still right—more
   right than Y states.
2. **Scope and 10k risk.** Two-layer shadows on every sticky and image, screen-size frame
   titles that must be recomputed per camera change, a new dark inverse toast palette, and a
   large inspector/selection-bar rework arrive together; no caching (`perfectDrawEnabled`,
   `listening(false)`, cached shapes) or virtualisation is proposed. Removing the selected-tool
   underline is also a colour-only active state (contrast 5.01 does not satisfy WCAG 1.4.1 by
   itself); keep a non-colour cue or rely on an explicit `aria-pressed` plus a shape change.
   The two `rgba()` colour tokens also break the current `contrast.test.js` hex assertion unless
   the test is extended (Y names editing the test, but not this specific change).
3. **A few precision errors that matter because the rest is so measured.** The current frame is
   not a "square grey rectangle"; it is a wide (~360×265), unfilled canvas-coloured rectangle
   with a thin `#d9d7e4` border and a title inside (pixel sample below). The CSS and Konva shadow
   definitions are not visually equivalent, so a DOM preview and the canvas/PNG may not match.
   And the phone before/after misses the visible empty-state prompt while More is open, which X
   explicitly hides.

## Factual errors, with evidence

### X

No contrast-arithmetic errors found. Recomputed with the WCAG formula:

| Claim in X                                                   |                                          Recomputed | Verdict                                        |
| ------------------------------------------------------------ | --------------------------------------------------: | ---------------------------------------------- |
| `text.primary` / `action.ghostPressed` `#292735` / `#e8e6ef` |                                             11.84:1 | correct                                        |
| `text.secondary` / `#e8e6ef`                                 |                                              4.63:1 | correct                                        |
| `border.strong` / `#e8e6ef`                                  |                                              3.53:1 | correct                                        |
| `focus.ring` / `#e8e6ef`                                     |                                              4.81:1 | correct                                        |
| `canvas.grid.line` `#ebe9f2` / `surface.canvas` `#f8f7fb`    |                                              1.13:1 | correct (decorative)                           |
| `text.onCustomLight` "exceeds 4.66:1"                        | black exceeds 4.66 whenever white fails on the fill | correct, but the "fallback range" is undefined |

Other precision issues (not arithmetic errors): X calls the empty-state card a "bordered box of
full-width buttons"; the buttons are full-width inside the card, but the card is a 280 px
floating surface, not full-width. X's `shadow.sticky` is a CSS-only token, so "use cu for shadow
geometry" still leaves the Konva numbers to be invented. X's `color.canvas.grid.line` row is
labelled an addition/change but is an existing token being changed from `#e0dee9` to `#ebe9f2`;
the table header covers this, so it is not a factual error.

### Y

Y's claimed ratios are otherwise accurate. These are the errors/imprecisions found:

| Claim in Y                                                                    |                                                                                                                                                                       Evidence | Verdict                                                                                           |
| ----------------------------------------------------------------------------- | -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | ------------------------------------------------------------------------------------------------- |
| `text.secondary` `#676478` on `sticky.green` `#cdebdc` "passes 4.5:1"         |                                                                                                                                                                    **4.498:1** | wrong; green fails the `>= 4.5` test. Only yellow (5.004) passes.                                 |
| `action.primary` "about 2.5 on dark custom fills"                             |                                                                                                                                         2.688 on `#152237`; 2.463 on `#292735` | acceptable rounding, not 2.5 for the screenshot's `#152237`                                       |
| The current "Planning" frame is a "square grey rectangle"                     | `outline-1440.png` (TASK-122) frame ≈360×265; interior sample = `rgb(248,247,251)` = `surface.canvas`, not grey and not square; border sample = `rgb(217,215,228)` = `#d9d7e4` | wrong description; the "wireframe" complaint is still valid                                       |
| Frame border `border.default` is adequate for a meaningful boundary           |                                                                                                                                             `#d9d7e4` / `#f8f7fb` = **1.33:1** | below the brief's 3:1 graphic requirement; unaddressed, no exemption stated                       |
| CSS `shadow.sticky` and Konva `shadow.canvas.sticky` describe the same shadow |                                                                                                     CSS is two layers at 0.08 opacity; Konva is one layer 0.14/8 blur/3 offset | not equivalent; DOM preview vs canvas/PNG can diverge                                             |
| `selection.marqueeFill` and `scrim` as new colour tokens                      |                                                                                         `rgba(...)`, while `contrast.test.js` requires `^#[0-9a-f]{6}$` for every colour token | the test must be extended; Y says "edit contrast.test.js" but does not call out the hex assertion |

All other contrast pairs checked match exactly: `text.onInverse`/`surface.inverse` = 14.62;
`text.linkOnInverse`/`surface.inverse` = 8.11; `border.control` against panel/canvas/sunken =
3.69/3.46/3.19; `action.primary`/`selection.halo` = 5.94; `action.primary`/`surface.canvas` =
5.57; `action.primary`/`surface.inverse` = 2.46; `text.primary` vs the 11 stickies = 7.00 (coral)
to 12.79 (yellow); `text.secondary`/canvas = 5.36; `text.onPrimary` on all six presence colours
≥ 5.64. The green sticky is the only numeric miss.

## Would a merge beat the winner?

**Yes—if it stays Y-shaped and takes only X's correctness/behavioural machinery.** Y's visual
system is the part worth keeping; X's best material is exactly what Y lacks (frame boundary
contrast, collision algorithm, custom-fill/export rules, IME/draft and input parity, connector
robustness). A disciplined merge would score above 8.44, likely ~8.9, because it repairs Y's one
likely constraint failure and closes its export/IME/perf gaps without giving up the design
language. A grab-bag merge of both documents would be worse than either.

### Base document

Keep **Y §§1–3, 4.2–4.6, 4.8–4.11, 5, 6, 7, 8** as the base. In particular keep Y's principles,
tokens, sticky/shape/text/pen/image/selection/presence values, outside frame title, inverse toast,
6-column fill popover, zone table, phone specifics, motion table, before/after and implementation
order.

### Take from X, exactly

| X section (X's numbering)                                                                                                                                 | Where it goes in Y    | What to take                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X §3, "For arbitrary fills…" paragraph (after the object table)                                                                                           | Y §3.1/§3.6 and §2.1  | The composite/onPrimary/`text.onCustomLight` algorithm, the opaque contrast patch for transparent export, and "reuse the same wrapping and contrast rules in canvas, DOM editing and SVG/PNG"; add X's `color.text.onCustomLight` token and a dedicated custom-fill unit test (not a token pair). |
| X §3, Connector row                                                                                                                                       | Y §3.4 and §5         | "Attachment wins over snap", "keep the old attachment until confirmation", independent crossings, reroute-preserves-attachment-and-bends, 24 px/44 px hit band, and the labelled Size/ports fallback when hit boxes overlap.                                                                      |
| X §3, the paragraph beginning "Give the local resize or connector hit target priority…"                                                                   | Y §3.4/§3.6           | The hit-priority rule and the named port/size fallback; also the "one change across eligible objects is one undo" sentence if not already in Y §4.6.                                                                                                                                              |
| X §3, Presence paragraph                                                                                                                                  | Y §3.7                | Offset remote outline 4 px when local selection coincides; stack colliding tags in roster order and collapse overflow to a count; move cursor labels inward at viewport edges; pass pointer events through and keep cursor movement out of live announcements.                                    |
| X §4, "Placement order" paragraph                                                                                                                         | Y §4.1                | Replace Y's static zone table's collision handling with X's measurement/candidate/8 px-clearance/sheet-fallback/focus-restore algorithm; keep Y's zone names and 12 px inset.                                                                                                                     |
| X §4, Inspector row, "Only card/plugin selection can auto-open… Close suppresses auto-open for that board view until remount"                             | Y §4.7 and Y §9.2     | X's broader board-view suppression (the hands-on review complaint); keep Y's "inspector is for record fields" and Y's marked relaxation.                                                                                                                                                          |
| X §4, Menus and swatches, "One change across eligible objects is one undo"                                                                                | Y §4.6                | The explicit undo contract for multi-select fill changes.                                                                                                                                                                                                                                         |
| X §4, Export row, defaults                                                                                                                                | Y §4.10               | Grid, transparency and discussion backup off by default; keep dimensions/progress/fallback/policy messages inside the panel; X's "Copy where available".                                                                                                                                          |
| X §5, "Input parity" bullet                                                                                                                               | Y §5                  | XY/W/H/angle/1 cu nudge; named moves for frames/plugin lists; marquee "Select multiple"; directional pan and Zoom/Fit; tap-two-to-connect and list for overlapping ports; button-based sheet resize.                                                                                              |
| X §3, Text row, "Retain the draft through keyboard dismissal and IME composition" and X §4 shortcut-sheet "let text input and IME consume their own keys" | Y §3.1/§3.2 and §4.11 | Explicit IME/draft ownership; add X's "exclude unavailable/disabled bindings" sentence to Y's shortcut sheet.                                                                                                                                                                                     |
| X §3, Shape row, hatch contrast patch; X §3, Image row, alt text                                                                                          | Y §3.2/§3.5           | "Keep a solid patch 4 cu beyond the label when hatching or a variable backing would impair contrast"; keep alternative text in the readable content view.                                                                                                                                         |
| X §8 acceptance gates                                                                                                                                     | Y §8                  | The concrete 50/100/200% selection, touch hit, overlapping-port, one-undo-per-edit and no-drag checks; keep Y's automated tests.                                                                                                                                                                  |

### Fix inside Y while merging

- **Y §3.3 frame:** change the 1 px `border.default` to `border.strong` (X's frame choice) or add
  a new 3:1 frame-border token and a contrast pair; without that, the frame boundary fails the
  brief. Do **not** take X's title-inside band; keep Y's outside title.
- **Y §2.1:** correct "green passes 4.5" to "only yellow passes; green is 4.498 and also fails",
  and keep `text.primary` for the creator footer. Add the custom-fill unit test from X.
- **Y §2.2:** make the CSS and Konva shadows equivalent (or document the mapping and test it in
  SVG/PNG), so the DOM preview, canvas and export agree.
- **Y §4.3:** keep a non-colour selected-tool cue (Y's fill/colour alone is a 1.4.1 risk); a
  2 px underline, border, or explicit `aria-pressed` plus a shape change.
- **Y §4.7/phone:** add X's "collapse the empty-state prompt while a tool menu/sheet is active"
  to fix `phone-more-390.png`.
- **Y §2.1 tokens:** decide how `selection.marqueeFill` and `scrim` are represented or extend
  `contrast.test.js` for `rgba()` before adding them.

### Do **not** merge

X's inside-frame title band, its retained purple tool underline, its green save pill/purple local
Export, its 4-column 24 px swatch grid (Y's 6-column/current-name header is the better Miro
treatment), its CSS-only shadow token, or its generic "neutral chrome" principle. Also do not
import X's terse screenshot table over Y's more useful before/after narrations.

## Verification limits

- **Performance at 10,000 objects:** not measured. Both proposals add a resting shadow per
  sticky; Y also adds shadows on images and screen-size frame titles. Neither entry includes a
  cache/virtualisation plan. This is the largest shared unproven risk.
- **Export fidelity:** Y's dual shadow token is the better design, but its CSS and Konva forms do
  not currently match; X's export mapping is underspecified. Neither is verified by rendering.
- **IME:** X is more explicit about draft/IME ownership; Y mentions IME in its shortcut sheet and
  test step but not in the sticky editor. Physical-device IME is not verified for either.
- **Phone:** both cover 44 px targets, safe area, visual viewport and sheets; Y has the stronger
  visual/zone detail, X the stronger non-drag/input-parity list. Physical-device touch,
  keyboard, rotation and safe-area behaviour remain unverified.
