# Blanco Design Guideline v2 (Merged)

Status: merged proposal combining `version-claude.md` (base) with the selected behavioural,
contrast and verification rules from `version-codex.md` and the four blind judge reviews.
Measured colours, `#6650c7`, Inter and Noto Sans TC, the R-28 layout and the 3 + 8 sticky
palette stay fixed. Section 9 is the only place that proposes relaxing a constraint.

The chrome layout is already at Miro or FigJam level. The content layer and panels are not: this
guideline fixes those while keeping the shell.

---

## 1. Design principles

| #   | Principle                                                                                                                                                                              | What it changes in Blanco                                                                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | **Objects are physical, chrome is paper-thin.** Content gets depth (soft shadow, no outline). Chrome gets a 1 px ring and a float shadow, with no grey input wells.                    | Stickies lose their `border.subtle` stroke and gain `shadow.sticky`. Panels drop grey wells. Frames become flat white areas with an outside title.                                                                                                                                                        |
| P2  | **Purple means "yours, now".** `action.primary` marks four things only: your selection, the active tool, keyboard focus, and one primary button per surface.                           | Local `Export`, the `"Saved locally"` pill fill (keeping only the 8 px `status.success` status dot), and post-click mouse focus rings stop being purple or green. Logo tile and Empty-state `Add a sticky` are explicit exceptions; `Share` (or a dialog confirm) is the primary filled button otherwise. |
| P3  | **Weight comes from size, not boldness.** UI text is 400. Emphasis is 500. 600 is for titles of 18 px and up.                                                                          | Board name, kanban card titles, outline rows, inspector labels and selection-bar labels drop from 600–700 to 400–500.                                                                                                                                                                                     |
| P4  | **Edit where you look.** Style lives on the selection bar. The inspector is for record fields of cards and plugin objects.                                                             | Sticky colour, lock and position move from the inspector to the selection bar and its More menu. The inspector never opens for stickies, shapes or text.                                                                                                                                                  |
| P5  | **Every surface claims a zone and never overlaps another.** Floating UI uses six fixed zones with 12 px insets; popups measure, flip or fall back to a sheet instead of colliding.     | Toasts stop covering the phone dock. Dock popovers, outline and inspector cap heights 12 px above the bottom groups.                                                                                                                                                                                      |
| P6  | **No browser-default controls.** Every input, radio, checkbox, switch, select and field group comes from `packages/react/src/ui/` styled from `@blanco/theme` (Radix where available). | Custom-colour popover, kanban Checklist, Move to, export options and outline buttons are restyled and enforced by a test (section 8).                                                                                                                                                                     |
| P7  | **Same command, three surfaces.** Desktop selection bar, tablet bar at 44 px, phone action bar above the dock keep the same labels and order.                                          | Phone colour sheet and desktop Fill popover share the same 6-column grid, names and order.                                                                                                                                                                                                                |

---

## 2. Tokens

Names follow `tokens.json` (`color`, `size`, `type`, `shadow`, `motion`). After editing, run
`node tools/design/generate-theme.mjs` and add the listed pairs to `contrast.text` or
`contrast.graphic` for `tools/design/contrast.test.js`. All new `color.*` tokens remain
six-digit hex so the existing hex-format check in `contrast.test.js` passes unchanged.

### 2.1 Colour (new or changed)

| Token                        | Value                     | Use                                                                                              |
| ---------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------ |
| `surface.inverse`            | `#292735`                 | Toasts, tooltips, `kbd` chip backing.                                                            |
| `text.onInverse`             | `#ffffff`                 | Text on `surface.inverse`.                                                                       |
| `text.linkOnInverse`         | `#c4b8ff`                 | Toast action (`Undo`) and focus ring on inverse surfaces.                                        |
| `text.onCustomLight`         | `#000000`                 | Last-resort ink for custom fills when both `text.primary` and `text.onPrimary` fall below 4.5:1. |
| `border.control`             | `#858398`                 | Boundary of empty inputs, checkboxes, radios and custom swatch.                                  |
| `selection.halo`             | `#ffffff`                 | 1 px white flanks on both sides of local selection and inner halo for remote selection.          |
| `selection.marqueeFill`      | `#6650c7`                 | Marquee fill (applied at 8% opacity in Konva/CSS). Decorative.                                   |
| `scrim`                      | `#292735`                 | Dialog backdrop (applied at 32% opacity in CSS).                                                 |
| `canvas.grid.lineMinor`      | `#ecebf2`                 | Lines grid, minor 16 cu lines. Decorative (Q-01 exemption).                                      |
| `canvas.grid.line` (changed) | `#e0dee9` (unchanged hex) | Becomes the **major** line every 4th line (64 cu).                                               |

**Contrast pairs to add** (WCAG 2.2 formula):

| Pair                                       | Ratio                          | Group   |
| ------------------------------------------ | ------------------------------ | ------- |
| `text.onInverse` / `surface.inverse`       | 14.62                          | text    |
| `text.linkOnInverse` / `surface.inverse`   | 8.11                           | text    |
| `text.onCustomLight` / `surface.panel`     | 21.00                          | text    |
| `border.control` / `surface.panel`         | 3.69                           | graphic |
| `border.control` / `surface.canvas`        | 3.46                           | graphic |
| `border.control` / `surface.sunken`        | 3.19                           | graphic |
| `action.primary` / `selection.halo`        | 5.94                           | graphic |
| `border.strong` / `surface.canvas`         | 4.21                           | graphic |
| `text.primary` / each of the 11 `sticky.*` | 7.00 (coral) to 12.79 (yellow) | text    |

Why: `text.secondary` passes 4.5:1 only on `sticky.yellow` (5.00:1); `sticky.green` is 4.498:1,
`sticky.coral` is 2.74:1 and `sticky.violet` is 2.79:1. Creator footers therefore use `text.primary`.
`action.primary` is 2.84 on coral and 2.89 on violet, so selection uses white flanks (`selection.halo`).
`action.primary` on `surface.inverse` is 2.46, so inverse surfaces use `text.linkOnInverse`.

### 2.2 Size, radius, shadow, type, motion

| Token                                                                                  | Value                                                                    | Use                                                           |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `size.chrome.inset` / `size.chrome.gap`                                                | 12 / 8                                                                   | Viewport edge inset / gap between floating surfaces           |
| `size.dock.height` / `size.dock.heightTouch` / `size.dock.heightPhone`                 | 48 / 52 / 64                                                             | Creation dock height: desktop, tablet, phone                  |
| `size.selection.outline` / `size.selection.outlineMember`                              | 2 / 1                                                                    | Local selection stroke / multi-select member stroke (px)      |
| `size.selection.handle` / `size.selection.handleHit` / `size.selection.handleHitTouch` | 8 / 24 / 44                                                              | Handle square / fine-pointer hit / `target.min` hit (px)      |
| `size.selectionBar.offset`                                                             | 12                                                                       | Selection bounds to selection bar (8 px fallback min)         |
| `size.presence.outline`                                                                | 1.5                                                                      | Remote selection stroke (px)                                  |
| `size.port` / `size.port.hit` / `size.port.hitTouch`                                   | 8 / 24 / 44                                                              | Port dot and hit areas (also 24/44 for connector/pen bands)   |
| `size.sheet.shortHeight`                                                               | 480                                                                      | Full-height editing sheet threshold (visual-viewport height)  |
| `size.radius.sticky` / `size.radius.frame` / `size.radius.shape`                       | 4 / 8 / 8                                                                | Canvas units                                                  |
| `shadow.sticky`                                                                        | `0 1px 2px rgba(41,39,53,0.08), 0 4px 10px rgba(41,39,53,0.08)`          | CSS form: DOM previews, SVG `feDropShadow` export             |
| `shadow.canvas.sticky`                                                                 | `{ color: "#292735", opacity: 0.14, blur: 8, offsetY: 3 }`, canvas units | Konva form: full-detail sticky/image at rest, PNG export      |
| `shadow.canvas.stickyLift`                                                             | `{ color: "#292735", opacity: 0.20, blur: 20, offsetY: 10 }`             | Konva form: dragged sticky (preview only)                     |
| `type.boardName` / `type.tooltip` / `type.kbd`                                         | 16/24·500 / 12/16·500 / 11/16·500                                        | Board pill, tooltips, tabular `kbd` chips                     |
| `type.frameTitle` / `type.dockLabel`                                                   | 13/18·500 / 11/14·500                                                    | Screen-size outside frame title / phone dock & tile labels    |
| `type.canvas.s` / `m` / `l` / `xl`                                                     | 14/20, 16/24, 24/32, 36/44 · 400                                         | Text block sizes (`m` equals `type.note`)                     |
| `motion.easing.standard` / `enter` / `exit`                                            | `cubic-bezier(0.2,0,0,1)` / `(0,0,0.2,1)` / `(0.4,0,1,1)`                | Chrome motion curves                                          |
| `motion.camera` / `motion.toastHold` / `motion.toastHoldAction`                        | 280 / 5000 / 8000                                                        | Camera glide; toast hold without / with action (hover pauses) |

Existing `motion.fast` (120), `motion.standard` (200) and `motion.sheet` (240) stay.

---

## 3. Canvas objects

All strokes listed as "screen px" use `strokeScaleEnabled: false`; everything else is in canvas
units (cu). Both Dots (1.5 px on 16 cu) and Lines (`canvas.grid.lineMinor` every 16 cu,
`canvas.grid.line` major every 64 cu) anchor at the board origin and **double the displayed
interval whenever the projected gap drops below 12 px**. Snap stays off by default at 16 cu.

### 3.1 Sticky

- **Geometry & fill:** 160 × 160 cu, grows downward on wrap (`size.radius.sticky` 4 cu), opaque
  `sticky.*` or custom fill. **No resting stroke** unless fill contrast against `surface.panel` is
  below 1.15:1, in which case draw 1 cu `border.default`.
- **Shadow & performance:** Draw `shadow.canvas.sticky` only when `detail === "full"` in
  `packages/konva/src/painters.ts` (never in placeholder detail at low zoom / 10,000 objects), set
  `shadowForStrokeEnabled: false`, and cache static sticky shapes where zoom permits. While
  dragging, apply `shadow.canvas.stickyLift` (preview only, hard rule 6).
- **Text & creator footer:** `type.note` 16/24 · 400 at 16 cu padding; creator footer 12/16 · 400
  in `text.primary` (never `text.secondary`), 16 cu from bottom-left.
- **Custom-fill ink & export parity:** For arbitrary fills, composite opacity over the displayed
  backing and pick the stronger of `text.primary` and `text.onPrimary` when it passes 4.5:1;
  otherwise fall back to `text.onCustomLight` (`#000000`). Use the same ink rule for the creator
  footer. Place an opaque contrast patch 4 cu beyond labels whenever hatching or a variable
  backing impairs 4.5:1 contrast, including transparent exports. Reuse identical wrapping and
  contrast rules in Konva, DOM editing and SVG/PNG.

### 3.2 Shape, text, pen and image

| Object | Specification                                                                                                                                                                                                                                                                                      |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shape  | White `surface.panel` fill, 2 cu `border.strong`, `size.radius.shape` 8 cu; `type.note` centred with 12 cu inset. Hatch/opacity as today, with a 4 cu solid label patch when needed for 4.5:1.                                                                                                     |
| Text   | `type.canvas.m` default (S/M/L/XL), no box at rest. Edge handles set wrapping width (min 48 cu); corner handles scale font. Retain drafts across IME composition and keyboard dismissal.                                                                                                           |
| Pen    | Fine 2, Medium 4, Bold 8 cu, round caps/joins, `tension: 0.35`. `packages/export/src/svg.ts` must convert the Konva cardinal spline (`tension: 0.35`) to equivalent SVG cubic Béziers so canvas and SVG match. Hit band: **24 px mouse, 44 px touch**. Includes non-drag **Add stroke by points**. |
| Image  | Corner 4 cu, no border, `shadow.canvas.sticky` (`detail === "full"` only, `shadowForStrokeEnabled: false`). Loading: `surface.sunken` + 24 px icon. Failed: adds 1.5 px dashed `border.control`, `"Could not load image"` and **Retry**.                                                           |

### 3.3 Frame (section)

| Property      | Value                                                                                                                                                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fill & border | `surface.panel` fill, **1 screen px `border.strong`** (4.21:1 on `surface.canvas`; replaces `border.default`), `size.radius.frame` 8 cu, no shadow.                                                                                          |
| Title         | **Outside**, 6 screen px above top-left, `type.frameTitle` 13/18 · 500 in `text.secondary` (hover `text.primary`, selected `action.primary`), ellipsised at frame width. Screen size so it never scales below readable size when zoomed out. |
| Hit & export  | Title selects the frame; empty interior starts a marquee. Export draws the border at 1 cu and the title at 13/18 cu (100% zoom equivalent).                                                                                                  |

### 3.4 Connector

2 cu `border.strong` (weights 1/2/4 cu), open arrow 10 cu / ±28° or filled 10 × 9 cu, elbow
radius 8 cu, dashed 6/4 or dotted 0/6 scaled by weight. Label 14/20 · 400 on a `surface.canvas`
patch (2 × 6 padding). Hover: 6 px `selection.marqueeFill` underlay. Hit band: **24 px mouse /
44 px touch** (`size.port.hit` / `size.port.hitTouch`). Endpoint handles 10 px circles; bend 8 px
square. Preview: 2 px dashed `action.primary`, 8 px ports growing to 12 px on capture. Non-drag:
Change start/end, Reverse, Reset route, Connect to… and named port list.

### 3.5 Selection

- **Outline:** Drawn **outside** bounds with **white flanks (`selection.halo`) on both sides** of
  the 2 px `action.primary` ring (1 px inner halo, 2 px purple, 1 px outer halo) in screen px, so
  selection stays crisp on both dark custom fills and light canvas.
- **Handles:** 4 corner 8 × 8 px squares (`surface.panel`, 1.5 px `action.primary` stroke, radius 2);
  shapes/frames/images add 4 edge handles; stickies use corners only. Hit area 24 px fine / 44 px
  coarse. Below 24 px screen size show only bottom-right.
- **Overlapping targets:** Give local resize/connector hit targets priority only within the
  object's own box; when targets overlap, keep visible selection and route ambiguous edits to
  `Position and size` or a named port list.
- **Hover, multi-select, marquee, locked:** Hover 1 px `action.primary` outside unselected bounds;
  multi-select shows 1 px `action.primary` per member + full union box; marquee uses
  `selection.marqueeFill` (8% opacity) + 1 px `action.primary`; locked hides handles and shows a
  16 px lock badge. Non-drag: `Position and size…` and arrow/Shift+arrow (1 / 16 cu).

### 3.6 Presence

18 px cursor in `presence.n` with 1.5 px white edge; name chip offset `(12, 16)`, height 20,
`radius.pill`, `type.tooltip` in `text.onPrimary`. Remote selection: 1 px `selection.halo` + 1.5 px
`presence.n`, no handles, name chip top-left; offset 4 px outward when coinciding with local
selection. Live editing: 2 px `presence.n` caret with 16 px name chip. **Edge & collision rules:**
clamp cursor/selection chips 8 px inside viewport edges; stack colliding tags in roster order and
collapse overflow into a count linked by name in People. Idle fades labels at 3 s and pointers at
10 s.

---

## 4. Chrome components

Floating surfaces use `surface.panel`, 1 px `border.subtle`, `shadow.float` (`shadow.overlay` for
menus/popovers/dialogs) and `radius.lg` (12). Lucide 20 px icons at stroke 1.75. Under
`target.min` (coarse pointer or `< 1024 px`), controls smaller than 44 px extend hit areas/heights
to 44 × 44 px.

### 4.1 Zones and placement order (P5)

| Zone                | Holds                                         | Rule                                                             |
| ------------------- | --------------------------------------------- | ---------------------------------------------------------------- |
| Top-left            | Board pill, Outline below                     | Outline top `68 px`; max height ends 12 px above bottom zone.    |
| Top-right           | People, Search, Share/Export; Inspector below | Same height rule as Outline.                                     |
| Bottom-left / right | Undo, Redo / −, %, +, Fit                     | Reserved before popups/bars.                                     |
| Bottom-centre       | Dock; popovers open upward                    | Clamped horizontally clear of bottom-left/right groups.          |
| Toast lane          | 12 px above dock (or action bar)              | Moves to top-centre (`inset + 12`) while a dock popover is open. |

**Placement order:** Reserve safe insets, top groups, dock, History, Zoom/Fit and the open primary
panel before placing a selection bar, popup or toast. Measure actual bounds after reflow/resize.
Try above, below and opposite positions with 8 px clearance; constrain height and scroll inside if
needed. If no candidate fits without colliding, fall back to a single sheet or dialog. Make the
smallest camera shift needed to keep the active selection visible when a panel opens. Only one
primary panel opens at a time (explicit panels win over auto-open). Escape closes the innermost
surface first and restores focus to its trigger (or nearest surviving board control).

### 4.2 Board pill, dock and menus

- **Board pill:** Height 48, padding 4, 28 × 28 purple logo tile, `type.boardName` 16/24 · 500,
  save indicator with **no pill fill** (8 px `status.success` dot + `type.caption` `text.secondary`).
  Top right: Search, Comments, People, filled `Share` on shared boards, **ghost `Export`** on local
  boards.
- **Dock:** Height 48, 40 × 40 buttons (`[Select] | [Sticky, Text, Shape, Pen, Connector, Comment] | [More]`).
  Hover `action.ghostHover`, pressed `border.subtle`, keyboard focus 2 px `focus.ring` at 2 px
  offset (`:focus-visible` only). **Selected tool:** `surface.primarySubtle` fill, `action.primary`
  icon **plus a 2 px `action.primary` underline** (non-colour cue for WCAG 1.4.1). Unavailable:
  40% opacity, `aria-disabled`, reason in tooltip.
- **Tooltips & menus:** Inverse tooltips (`surface.inverse`, `type.tooltip`, `kbd` chip). Radix
  menus (`min-width: 200`, 40 px rows, `action.ghostHover` highlight, `text.danger` destructive).

### 4.3 Selection bar & Colour picker

- **Selection bar:** Height 48, icon-only (`Fill` 20 px swatch circle, `Aa`, `Align`, `Details`
  for cards/plugins, `More`). Uses placement order (4.1) above/below selection, hides during drag.
  `More` holds Duplicate, Move to frame, Connect to…, Bring forward, Send backward, Lock,
  `Position and size…` (2 × 2 X/Y/W/H fields, 32 px desktop / 44 px touch) and Delete.
- **Colour picker:** 240 px popover, sentence-case colour name header (`"Yellow"` or
  `"Custom · #152237"`), 6-column grid of the 11 named swatches + `+` (24 px circles in 32 px
  cells; 28 / 44 px on phone) with `action.primary` selection ring + contrast check, plus Recent row.
  `+` swaps in a 160 px hue/saturation area (arrow-key operable), hex input (`border.control`),
  **Apply** and **Cancel**.

### 4.4 Inspector, Outline, Toasts, Empty state, Export & Shortcuts

- **Inspector:** Auto-opens **only** for cards and plugin objects (product p7). Closing suppresses
  reopening for that same object until **Details** is chosen; selecting a different card opens it.
  One inspector at a time (multi-select shows shared fields under `"3 cards"`). 320 px wide, 36 px
  white fields with 1 px `border.control`, `type.label` above, `"Column · Backlog [Move to]"` row,
  borderless Radix checklist (16 px boxes).
- **Outline:** 300 px wide, 36 px single-line rows (16 px type icon, name in `type.body` 400, frame
  rows 500 with chevron), 36 px `surface.sunken` search (`:focus-visible` ring only), jump arrow on
  hover/focus.
- **Toasts:** `surface.inverse`, height 40, `text.onInverse`, `text.linkOnInverse` action, max 2
  stacked, `polite` / `assertive` on failures.
- **Empty state:** No enclosing card. Hint `"Start with a sticky, or pick an example."` + three
  36 px pill chips: **Add a sticky** (filled `action.primary`, explicit P2 exception), **Add object**,
  **Choose example**. **Collapses while a tool menu or sheet is open** and disappears on first object.
- **Dialogs & Export (`board.export`):** `radius.xl` 16, `shadow.overlay`, `scrim` (32% opacity).
  Export has a 280 × 200 live preview + segmented controls (What, Format, Scale) and Radix switches
  (Transparent background, Include grid, Include discussions), `surface.warningSubtle` warnings with
  **Show objects**, Copy + Download.
- **Shortcut sheet:** `?` (Shift + /) or board menu; reads live bindings from `tools` in
  `chrome-actions.ts` via `activeShortcut`. Text inputs and IME consume their keys before the
  shortcut sheet intercepts them.

---

## 5. Phone and tablet

- **Phone (`< 600 px`):** Floating header pill at 8 px inset (outline icon, truncated title, save
  dot, 44 px Share/Export icon). Bottom dock at 8 px inset above `env(safe-area-inset-bottom)`,
  height `size.dock.heightPhone` 64, 4 borderless cells (`44 × 52` min) with `surface.primarySubtle`
  - `action.primary` + 2 px underline when selected. Fit floats 8 px above right. Selection uses a
    52 px action bar 8 px above dock. Toasts sit 8 px above dock/action bar.
- **More tools sheet:** `"Create"` 4-column grid of 72 px borderless tiles filled with
  **`surface.sunken`** (as shipped in TASK-124a, `5d4a068`), `radius.lg`, 24 px icon over
  `type.dockLabel`; `"View"` has 44 px Dots/Lines/None segmented control, Snap switch, Undo/Redo.
- **Editing on phone:** Single sheet with grab handle (36 × 4, peek/half/full; tap handle to step
  for non-drag parity). **Below `size.sheet.shortHeight` (480 px) visual-viewport height, switch to
  a full-height editor** with scrollable fields and **Done pinned above the keyboard** via
  `visualViewport`. Preserve draft, object ID, selection and zoom through **IME composition,
  keyboard dismissal and rotation**. Two fingers navigate even when a one-finger tool is active.
- **Input parity:** Expose X/Y/W/H, angle and 1 cu nudge buttons, named frame/plugin moves,
  Select multiple tap flow, Zoom pan buttons, two-tap Connect, named port lists, and keyboard
  alternatives for every drag.
- **Tablet (`600–1023 px`):** Desktop layout with 44 px targets (`size.dock.heightTouch` 52),
  People collapsed to one button, one panel at a time (320 px overlay inspector; pan to keep
  selection clear).

_Not verified:_ physical-device touch, safe-area, on-screen keyboard and IME behaviour require real
iOS Safari and Android Chrome testing (not verified in desktop emulation).

---

## 6. Motion

| What                              | Duration / Easing             | Property                              |
| --------------------------------- | ----------------------------- | ------------------------------------- |
| Button hover/press, sticky lift   | 120 ms (`fast`) / `standard`  | background, colour, Konva shadow      |
| Tooltip in/out, popover, sel. bar | 120 / 80 ms / `enter`/`exit`  | opacity, scale `0.97→1`, `translateY` |
| Panel open, toast in/out          | 200 ms (`standard`) / 120 out | opacity, `translateX ±8→0` / `Y 8→0`  |
| Sheet open/close                  | 240 (`sheet`) / 200 ms        | `translateY`                          |
| Sticky placed, camera jump        | 160 / 280 ms (`camera`)       | scale `0.94→1`, camera x/y/zoom       |
| Remote cursor                     | 80 ms linear                  | interpolated position                 |
| Selection outline, handles, hover | 0 ms                          | Never animated                        |

Reduced motion: all transitions, animations and camera jumps are 0 ms (Q-06); toast and presence
idle timers keep their durations.

---

## 7. Five screenshot comparisons

1. **Duplicated sticky (`notification-undo-1100.png`):** _Before:_ flat bordered stickies, bare
   purple selection with no handles, post-click focus ring on `More`, unrequested sticky inspector,
   white toast. _After:_ borderless shadowed stickies, white-flanked outside selection + 8 px
   handles, icon-only selection bar, no inspector, dark inverse toast.
2. **Empty board (`empty-board-1100.png`):** _Before:_ floating modal-like card with stacked
   buttons. _After:_ one-line hint and three pill chips on the canvas (collapses when More opens).
3. **Custom colour (`color-custom-desktop.png`, `color-sticky-dark.png`):** _Before:_ browser colour
   input, stacked inspectors for two stickies, uppercase `"YELLOW"`. _After:_ single Fill popover on
   selection bar, sentence-case header, styled hue picker + hex input, white-flanked selection crisp
   on `#152237`.
4. **Outline and frames (`outline-1440.png`):** _Before:_ `"Planning"` frame is a ~360×265
   `surface.canvas` rectangle with a faint `border.default` edge and its title inside touching a
   sticky; bold two-line outline rows. _After:_ `surface.panel` frame with 1 px `border.strong`
   edge and screen-size outside title; 36 px single-line outline rows.
5. **Phone (`notification-undo-390.png`, `phone-more-390.png`):** _Before:_ white toast covers the
   action row above the dock, `Export` sits flush at top-right, dock and More tiles have borders.
   _After:_ floating header pill with 44 px Export/Share, borderless dock cells with 2 px
   underline, `surface.sunken` borderless More tiles, dark toast 8 px above dock/action bar.

---

## 8. Implementation order

| #   | Change                                                                                                                                | Files                                                                                                                                                                                              | Acceptance gate                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Tokens, contrast pairs (`text.onCustomLight`, `border.strong`, inverse)                                                               | `docs/design/tokens.json`, `tools/design/generate-theme.mjs`, `packages/theme/src/tokens.ts`, `tools/design/contrast.test.js`                                                                      | `contrast.test.js` passes; every text/graphic token ≥ 4.5 / 3.0.                                                                                         |
| 2   | Sticky shadow (`detail === "full"`, `shadowForStrokeEnabled: false`), footer `text.primary`, custom-fill ink & patches, export parity | `packages/konva/src/painters.ts`, `fill-style.ts`, `text-wrap.ts`, `packages/export/src/svg.ts`, `png.ts`                                                                                          | Repeat dark/mid-tone sticky & transparent export checks; unit test for `text.onCustomLight`; **10,000-object frame-time check** passes (`perf.test.ts`). |
| 3   | White-flanked selection, handles, overlapping target routing, 24/44 px hit bands                                                      | `packages/konva/src/stage.ts`, `hit-test.ts`, `packages/editor/src`                                                                                                                                | Selection at 50/100/200% zoom, overlapping ports, one undo per edit.                                                                                     |
| 4   | Purple/weight discipline, active dock underline, `:focus-visible` only, shared `ui/` controls                                         | `packages/react/src/chrome-styles.ts`, `ui/*.tsx`, `plugins/kanban/src/styles.ts`                                                                                                                  | Font-weight ≤ 500 (< 18 px) check; no raw `<input>`/`<select>` outside `ui/` check.                                                                      |
| 5   | Selection bar, Fill popover, inspector auto-open only for cards/plugins                                                               | `packages/react/src/selection-bar.tsx`, `color-picker.tsx`, `panels.tsx`                                                                                                                           | Sticky/shape selection never opens inspector; same-card close stays closed.                                                                              |
| 6   | Inverse toasts, zone placement order, camera reveal & focus return                                                                    | `packages/react/src/notify.tsx`, `board-chrome.tsx`, `phone-layout.ts`, `focus-targets.ts`                                                                                                         | Crowded selection popup flip/sheet fallback; Escape & focus return.                                                                                      |
| 7   | Empty state chips + collapse on tool menu/sheet                                                                                       | `packages/react/src/empty-board.tsx`                                                                                                                                                               | Empty board & More-open screenshots.                                                                                                                     |
| 8   | Frames (`border.strong`, outside title), Pen SVG spline parity, grid interval doubling, presence clamping/stacking                    | `packages/konva/src/painters.ts`, `grid-layer.ts`, `presence-overlay.ts`, `packages/react/src/presence-ui.tsx`, `connector-gesture.ts`, `packages/export/src/svg.ts`                               | Zoom-out grid thinning, Pen SVG vs Konva parity, two-editor presence overflow.                                                                           |
| 9   | Inspector white fields, Radix checklist; Outline single-line rows                                                                     | `packages/react/src/panels.tsx`, `board-sections.tsx`, `section-list.tsx`, `sections-styles.ts`, `plugins/kanban/src/inspector.tsx`, `views.tsx`                                                   | Kanban & Outline screenshots + keyboard jump.                                                                                                            |
| 10  | Phone dock, `surface.sunken` More tiles, `< 480 px` full-height sheet & IME draft retention                                           | `packages/react/src/phone-toolbar.tsx`, `phone-sheet.tsx`, `phone-styles.ts`, `apps/demo/src/phone.css`                                                                                            | 320–430 / 768 / 1100 / 1440 px + short viewport; physical phone IME/OSK **not verified** locally.                                                        |
| 11  | Export preview dialog & Shortcut sheet                                                                                                | `apps/demo/src/board-files.tsx` (panel + `<select>`), `apps/demo/src/index.tsx` & `shared-board.tsx` (menu entries), `packages/react/src/ui/dialog.tsx`, `chrome-actions.ts`, `board-shortcuts.ts` | Export options, policy warnings, IME/input key precedence over `?`.                                                                                      |
| 12  | Motion tokens & reduced motion                                                                                                        | `packages/react/src/ui/styles.ts`, `packages/konva/src/stage.ts`                                                                                                                                   | Reduced-motion 0 ms transitions with non-zero hold timers.                                                                                               |

Feature IDs: `board.canvas`, `board.toolbar`, `board.inspector`, `board.sections`, `board.export`,
`board.connect`, `collab.presence`, `collab.sync-status`, `plugin.kanban`.

---

## 9. Proposed relaxations (separate; not assumed above)

1. **Presence palette:** Start remote members at `presence.2` and reserve `presence.1` (`#6650c7`)
   for a 6th+ member so remote selections never share the local selection hue (changes p7 Ian).
2. **Inspector remembers Close per session:** Keep the inspector closed for _any_ subsequent card
   until **Details** is clicked, rather than per-object (relaxes product p7).
3. **Desktop menu row height:** Allow 36 px menu rows at `≥ 1024 px` with a fine pointer instead
   of guide p5's 40 px (44 px on touch unchanged).

---

## Review changes applied

- **From X:** (1) Popup placement order → §4.1; (2) Custom-fill ink fallback (`text.onCustomLight`),
  contrast patches, `contrast.text` pair & unit test → §2.1, §3.1, §8 #2; (3) White flanks on both
  sides of selection → §3.5; (4) 24/44 px connector/pen hit bands + overlapping-target routing →
  §2.2, §3.2, §3.4, §3.5; (5) Presence edge clamping, stacking & overflow → §3.6; (6) Phone `< 480`
  full-height editor, pinned Done, IME/rotation retention & input key precedence → §2.2, §4.4, §5;
  (7) Grid interval doubling `< 12 px` → §3; (8) Empty state collapse → §4.4; (9) Acceptance-gate
  column → §8.
- **Fixes in Y:** (1) 2 px active-tool underline restored → §4.2, §5; (2) Frame `border.strong` +
  outside screen-size title export rule → §2.1, §3.3; (3) Export panel mapped to `board-files.tsx`
  and menu entries to `index.tsx` / `shared-board.tsx` → §8 #11; (4) Phone More tiles set to
  `surface.sunken`, no border → §5; (5) `size.` prefixes restored (`size.dock.heightTouch`,
  `size.port.hit`) and all new colour tokens kept six-digit hex → §2.1, §2.2; (6) P2 reconciled with
  `Add a sticky` exception and `status.success` dot → §1, §4.2, §4.4; (7) 10k-object shadow gating
  (`detail === "full"`, `shadowForStrokeEnabled: false`, caching, `perf.test.ts` gate) → §3.1,
  §3.2, §8 #2; (8) Pen `tension: 0.35` matched with SVG cubic Bézier export rule → §3.2; (9) Green
  sticky (`4.498:1`) and `outline-1440.png` frame description corrected → §2.1, §7 #4; (10)
  Per-object inspector close kept in §4.4 and session-wide suppression in §9.

## Owner decision (2026-12-03)

Approved as Blanco's design guideline for the visual polish round (R-29). All three proposed
relaxations in section 9 are adopted: remote presence colours start at `presence.2`; a closed
inspector stays closed for any card until **Details**; desktop menu rows are 36 px with a fine
pointer at 1024 px and wider (44 px on touch).
