# Blanco Design Guideline v2 (Claude entry)

Status: proposal for the design competition in `BRIEF.md`. Every value here is `proposed` unless
it is marked measured. Measured colours, the purple primary, Inter and Noto Sans TC, the R-28
layout and the sticky palette stay as they are. Section 9 is the only place that suggests
relaxing a constraint.

The chrome layout is already at Miro or FigJam level. The content layer and the panels are not:
this guideline fixes those and keeps the layout.

---

## 1. Design principles

| #   | Principle                                                                                                                                                                                                     | What it changes in Blanco                                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | **Objects are physical, chrome is paper-thin.** Board content gets depth (soft shadow, no outline). Chrome gets a 1 px ring and a float shadow, and nothing more.                                             | Stickies lose their `border.subtle` stroke and gain `shadow.sticky`. Panels lose grey input wells. Frames become flat white areas with an outside title, not grey rectangles.                                                                |
| P2  | **Purple means "yours, now".** `action.primary` marks four things only: your selection, the active tool, keyboard focus, and one primary button per surface.                                                  | Export in local mode, the "Saved locally" pill, the tool underline and focus rings after a mouse click stop being purple or green. The logo tile is the one brand exception. Share (or a dialog's confirm) is the only filled purple button. |
| P3  | **Weight comes from size, not boldness.** UI text is 400. Emphasis is 500. 600 is for titles of 18 px and up.                                                                                                 | The board name, kanban card titles, outline rows, inspector labels and selection-bar labels drop from 600–700 to 400–500.                                                                                                                    |
| P4  | **Edit where you look.** Style lives on the selection bar. The inspector is for record fields of cards and plugin objects.                                                                                    | Sticky colour, lock and position move from the inspector to the selection bar and its More menu. The inspector never opens for stickies, shapes or text.                                                                                     |
| P5  | **Every surface claims a zone and never overlaps another.** Floating UI is laid out in six fixed zones with 12 px insets. Transient UI flips or moves instead of colliding.                                   | The toast stops covering the phone dock. Dock popovers, the outline panel and the inspector get maximum heights that end 12 px above the bottom groups.                                                                                      |
| P6  | **No browser-default controls.** Every input, radio, checkbox, switch, select and field group comes from a shared `packages/react/src/ui/` component styled from `@blanco/theme` (Radix where Radix has one). | The custom-colour popover, the kanban Checklist group, Move to, the export options and the outline buttons are restyled. A test enforces this (section 8).                                                                                   |
| P7  | **Same command, three surfaces.** Desktop selection bar, tablet selection bar at 44 px, phone action bar above the dock. Labels and order stay the same.                                                      | The phone colour sheet and the desktop Fill popover use the same grid, the same names and the same order.                                                                                                                                    |

---

## 2. Tokens

Names follow `tokens.json` (dotted colour keys, `size.*`, `type.*`, `shadow.*`, `motion.*`).
After editing, run `node tools/design/generate-theme.mjs`. Add the listed contrast pairs to
`contrast.text` or `contrast.graphic` so `tools/design/contrast.test.js` checks them.

### 2.1 Colour (new or changed)

| Token                        | Value                     | Use                                                                                                       |
| ---------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------- |
| `surface.inverse`            | `#292735`                 | Toasts, tooltips, the kbd chip in tooltips. Same hex as `text.primary`.                                   |
| `text.onInverse`             | `#ffffff`                 | Text on `surface.inverse`.                                                                                |
| `text.linkOnInverse`         | `#c4b8ff`                 | Toast action (Undo) and the focus ring on inverse surfaces.                                               |
| `border.control`             | `#858398`                 | Boundary of empty inputs, checkboxes, radios and the custom swatch: anything identified only by its edge. |
| `selection.halo`             | `#ffffff`                 | 1 px separator between an object and its selection outline (see 3.6).                                     |
| `selection.marqueeFill`      | `rgba(102,80,199,0.08)`   | Marquee fill. The stroke is `action.primary`. Decorative.                                                 |
| `scrim`                      | `rgba(41,39,53,0.32)`     | Dialog backdrop.                                                                                          |
| `canvas.grid.lineMinor`      | `#ecebf2`                 | Lines grid, minor lines. Decorative (Q-01 exemption, like `canvas.grid.line`).                            |
| `canvas.grid.line` (changed) | `#e0dee9` (unchanged hex) | Becomes the **major** line, every 4th line (64 units).                                                    |

No measured colour changes. `canvas.dot` stays `#d4d2df`.

**Contrast pairs to add** (computed with the WCAG formula):

| Pair                                       | Ratio                          | Group                                                     |
| ------------------------------------------ | ------------------------------ | --------------------------------------------------------- |
| `text.onInverse` / `surface.inverse`       | 14.62                          | text                                                      |
| `text.linkOnInverse` / `surface.inverse`   | 8.11                           | text                                                      |
| `border.control` / `surface.panel`         | 3.69                           | graphic                                                   |
| `border.control` / `surface.canvas`        | 3.46                           | graphic                                                   |
| `border.control` / `surface.sunken`        | 3.19                           | graphic                                                   |
| `action.primary` / `selection.halo`        | 5.94                           | graphic                                                   |
| `text.primary` / each of the 11 `sticky.*` | 7.00 (coral) to 12.79 (yellow) | text (already listed, now also covers the creator footer) |

Three measured failures drove these choices:

- `text.secondary` on stickies passes 4.5:1 only on yellow (5.0) and green (4.5). It is 2.74 on
  coral and 2.79 on violet. The creator footer therefore uses `text.primary`, with hierarchy
  from size (12 px against 16 px).
- `action.primary` is 2.84 on coral and 2.89 on violet, and about 2.5 on dark custom fills. The
  selection outline therefore sits outside the object behind a white halo, so the colours next
  to it are always white (5.94) and the canvas (5.57).
- `action.primary` on `surface.inverse` is 2.46, so inverse surfaces use `text.linkOnInverse`
  for actions and focus.

### 2.2 Size, radius, shadow, type, motion

| Token                                                        | Value                                                                    | Use                                                               |
| ------------------------------------------------------------ | ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `size.chrome.inset`                                          | 12                                                                       | Viewport edge to any floating group (CSS px)                      |
| `size.chrome.gap`                                            | 8                                                                        | Between floating surfaces, and popover offset                     |
| `size.dock.height` / `dock.heightTouch` / `dock.heightPhone` | 48 / 52 / 64                                                             | Creation dock outer height: desktop, tablet, phone                |
| `size.selection.outline`                                     | 2                                                                        | Local selection stroke, screen px (measured p7)                   |
| `size.selection.outlineMember`                               | 1                                                                        | Per-object outline inside a multi-selection                       |
| `size.selection.handle`                                      | 8                                                                        | Handle square, screen px                                          |
| `size.selection.handleHit` / `selection.handleHitTouch`      | 24 / 44                                                                  | Invisible handle hit area: fine pointer / `target.min` conditions |
| `size.selectionBar.offset`                                   | 12                                                                       | Selection bounds to selection bar                                 |
| `size.presence.outline`                                      | 1.5                                                                      | Remote selection stroke                                           |
| `size.port` / `port.hit` / `port.hitTouch`                   | 8 / 24 / 44                                                              | Connector port dot and hit areas (existing rule, now tokenised)   |
| `size.radius.sticky`                                         | 4                                                                        | Canvas units, scales with zoom                                    |
| `size.radius.frame`                                          | 8                                                                        | Canvas units                                                      |
| `size.radius.shape`                                          | 8                                                                        | Canvas units, rectangle default                                   |
| `shadow.sticky`                                              | `0 1px 2px rgba(41,39,53,0.08), 0 4px 10px rgba(41,39,53,0.08)`          | CSS form: DOM previews, SVG `feDropShadow` export                 |
| `shadow.canvas.sticky`                                       | `{ color: "#292735", opacity: 0.14, blur: 8, offsetY: 3 }`, canvas units | Konva form: every sticky and image at rest, PNG export            |
| `shadow.canvas.stickyLift`                                   | `{ color: "#292735", opacity: 0.20, blur: 20, offsetY: 10 }`             | Konva form: sticky while dragged (preview only)                   |
| `type.boardName`                                             | 16 / 24 · **500** (value unchanged; the build renders ~600)              | Board pill title                                                  |
| `type.tooltip`                                               | 12 / 16 · 500                                                            | Tooltips, toast text on phone                                     |
| `type.kbd`                                                   | 11 / 16 · 500, tabular figures                                           | Shortcut chips                                                    |
| `type.frameTitle`                                            | 13 / 18 · 500, screen size                                               | Frame title above the frame                                       |
| `type.dockLabel`                                             | 11 / 14 · 500                                                            | Phone dock labels, phone tile labels                              |
| `type.canvas.s` / `m` / `l` / `xl`                           | 14/20, 16/24, 24/32, 36/44 · 400                                         | Text block sizes. `m` equals `type.note`                          |
| `motion.easing.standard`                                     | `cubic-bezier(0.2, 0, 0, 1)`                                             | Moves and resizes of chrome                                       |
| `motion.easing.enter`                                        | `cubic-bezier(0, 0, 0.2, 1)`                                             | Appearing surfaces                                                |
| `motion.easing.exit`                                         | `cubic-bezier(0.4, 0, 1, 1)`                                             | Disappearing surfaces                                             |
| `motion.camera`                                              | 280                                                                      | Fit, outline jump, search jump                                    |
| `motion.toastHold` / `toastHoldAction`                       | 5000 / 8000                                                              | Toast lifetime without / with an action; paused on hover or focus |

Existing `motion.fast` 120, `standard` 200 and `sheet` 240 stay.

---

## 3. Canvas objects

All strokes listed as "screen px" use `strokeScaleEnabled: false`. Everything else is in canvas
units and scales with zoom.

### 3.1 Sticky

| Property       | Value                                                                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Size           | 160 × 160 units, grows downward when text wraps (guide p6)                                                                                                                                  |
| Fill           | Chosen `sticky.*` or custom. Opaque.                                                                                                                                                        |
| Outline        | **None.** Remove the current 1 px `border.subtle` stroke. Fallback: when the fill is below 1.15:1 against `surface.panel` (white or near-white custom fills), draw 1 unit `border.default`. |
| Corner         | `size.radius.sticky` 4 units                                                                                                                                                                |
| Shadow         | `shadow.canvas.sticky`. While dragging, `shadow.canvas.stickyLift`. Drop back on release (no history entry, hard rule 6).                                                                   |
| Text           | `type.note` 16/24 · 400, `text.primary`, top-left, 16 units padding. Custom fills use the existing auto-contrast rule.                                                                      |
| Creator footer | 12/16 · 400 in `text.primary` (not `text.secondary`), 16 units from the bottom and left edges. Auto-contrast also applies.                                                                  |
| Editing        | Same fill, size and padding. No outline change. A 1.5 px caret in `action.primary`. Remote carets as in 3.7.                                                                                |

### 3.2 Shape and text

| Object     | Value                                                                                                                                                                            |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shape      | Fill `surface.panel`, stroke `border.strong` 2 units, rectangle corner `size.radius.shape` 8 units, label `type.note` centred with 12 units padding. Hatch and opacity as today. |
| Text block | `type.canvas.m` by default (S, M, L, XL). No box at rest. Selected: left and right edge handles set the wrapping width; corner handles scale the font.                           |

### 3.3 Frame (section)

| Property     | Value                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fill         | `surface.panel`                                                                                                                                                                                                                |
| Border       | 1 screen px `border.default`. No shadow (guide p3: frames flat).                                                                                                                                                               |
| Corner       | `size.radius.frame` 8 units                                                                                                                                                                                                    |
| Title        | **Outside**, above the top-left corner: `type.frameTitle` in `text.secondary` (5.36:1 on canvas), 6 screen px above the edge, truncated with an ellipsis at the frame width. Screen size, so it stays legible when zoomed out. |
| Title states | Hover: `text.primary`. Selected frame: title in `action.primary`. Double-click or Enter renames in place.                                                                                                                      |
| Hit          | Clicking the title selects the frame. Clicking the empty interior starts a marquee, so dragging inside a frame does not move it.                                                                                               |
| Export       | PNG and SVG render the border as 1 unit and the title at 13/18 units, as at 100% zoom, so the file matches what the board shows at 100%.                                                                                       |

### 3.4 Connector

| Property         | Value                                                                                                                                                                                               |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stroke           | 2 units `border.strong` (measured p14, p18), scaling with zoom like other content (guide p12). Weights 1, 2 and 4 units.                                                                            |
| End marker       | Open arrow, 10 units long with wings at ±28°, same stroke, round joins. Filled triangle: 10 × 9 units. Scales with stroke weight.                                                                   |
| Elbow corners    | 8 units radius                                                                                                                                                                                      |
| Patterns         | At 2 units: dashed 6/4, dotted 0/6 with round caps; scale with weight (guide p12)                                                                                                                   |
| Label            | 14/20 units · 400, `text.primary` on a `surface.canvas` patch, padding 2 × 6, radius 4; the stroke breaks behind it                                                                                 |
| Hover            | A 6 screen px `selection.marqueeFill` underlay. Hit band uses the existing `hitTolerance.mouse` 4 / `hitTolerance.touch` 12 screen px on each side.                                                 |
| Selected         | Endpoint handles: 10 px circles, 2 px `action.primary`, filled `action.primary` when attached and `surface.panel` when free. Bend handle: 8 px square, white with a 1.5 px `action.primary` stroke. |
| Selected handles | Endpoint, bend and port handles are screen px (they are controls, guide p3).                                                                                                                        |
| Creating         | Dashed `action.primary` preview at 2 px. The target gets a 2 px `action.primary` outline. Its ports grow from 8 to 12 px, and the capture port fills.                                               |
| Non-drag path    | Connector More menu: Change start, Change end (then tap a target), Reverse direction, Reset route; Connect to… on objects (guide pp10–11).                                                          |

### 3.5 Pen and image

| Object | Value                                                                                                                                                                                                                                                                                   |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pen    | Fine 2, Medium 4, Bold 8 units; round caps and joins; Konva `tension` 0.35 on the simplified points. Colours named as in 4.6: Ink `text.primary`, Purple `action.primary`, Green `status.success`, Blue `presence.4`, Rust `presence.3`, Red `status.danger`. One stroke is one object. |
| Image  | Corner 4 units, no border, `shadow.canvas.sticky` (P1). Loading: `surface.sunken` at the final bounds with a 24 px image icon in `text.secondary`. Failed: same, plus a 1.5 px dashed `border.control` edge, "Could not load image" in 12/16 and **Retry**.                             |

### 3.6 Selection

| Element                   | Value                                                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Outline                   | Drawn **outside** the bounds: a 1 px `selection.halo` ring touching the object, then a 2 px `action.primary` ring. Screen px.                                                                          |
| Handles                   | 4 corner squares of 8 × 8 px, fill `surface.panel`, 1.5 px `action.primary` stroke, radius 2, centred on the outline corners. Shapes, frames and images add 4 edge handles. Stickies use corners only. |
| Handle hit                | 24 px on a fine pointer, 44 px on a coarse pointer. Below 24 px object size on screen, show only the bottom-right handle.                                                                              |
| Hover (fine pointer only) | 1 px `action.primary` outside the bounds, no handles, no halo. Not shown on the selected object.                                                                                                       |
| Multi-select              | Each member: 1 px `action.primary`. The group: the full outline and handles around the union. The selection bar shows the count ("3 selected").                                                        |
| Marquee                   | `selection.marqueeFill` with a 1 px `action.primary` stroke. Objects highlight with the hover outline as they enter.                                                                                   |
| Locked                    | Outline as selected, handles hidden, and a 16 px lock glyph in a 20 px white circle at the top-right corner.                                                                                           |
| Non-drag path             | Position and size fields in the selection bar's More menu (4.5). Arrow keys nudge 1 unit; Shift + arrow nudges 16.                                                                                     |

### 3.7 Presence

| Element          | Value                                                                                                                                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cursor           | 18 px arrow filled in the member's `presence.n`, with a 1.5 px white edge.                                                                                                                           |
| Name chip        | Offset (12, 16) from the tip. Height 20, padding 0 × 8, `radius.pill`, fill `presence.n`, `type.tooltip` in `text.onPrimary` (5.64:1 or better for all six). Shifts inward 8 px from viewport edges. |
| Idle             | Name fades after 3 s and the pointer after 10 s (guide p16), using `motion.standard` opacity.                                                                                                        |
| Remote selection | 1 px `selection.halo` then 1.5 px `presence.n`, outside the bounds, **no handles**. Name chip (same style as above, height 18) sits on the top-left corner, above the outline.                       |
| Remote caret     | 2 px caret in `presence.n` with a name chip of height 16 above it, `type.kbd`.                                                                                                                       |

`presence.1` is the same purple as the local selection. They differ by shape: a thinner line, no
handles and a name chip.

---

## 4. Chrome components

Shared construction for floating surfaces: `surface.panel`, a 1 px `border.subtle` ring,
`shadow.float`, `radius.lg` (12). Popovers and menus use `shadow.overlay`. Icons are Lucide at
20 px with stroke 1.75, `text.primary` by default and `text.secondary` when unavailable at 40%
opacity, with a reason in the tooltip.

**Touch rule.** Under the `target.min` conditions (coarse pointer or width below 1024), every
control below that is drawn smaller than 44 px (32 px close buttons, 32 px swatch cells,
position fields, checklist rows, 36 px chips, 40 px toasts) gets a 44 × 44 hit area and 44 px
centre spacing. Fields, chips and toasts grow to 44 tall; icon buttons keep their drawing and
extend the hit area with padding.

### 4.1 Zones (P5)

| Zone          | Holds                                  | Rule                                                                                            |
| ------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Top-left      | Board pill, outline panel below it     | Outline panel top = inset + 48 + gap (68 px). Max height ends 12 px above the bottom zone.      |
| Top-right     | People, Search, Share; inspector below | Same height rule as the outline panel.                                                          |
| Bottom-left   | Undo, Redo                             |                                                                                                 |
| Bottom-centre | Dock; dock popovers open upward        | Popovers are clamped horizontally so they never overlap the bottom-left or bottom-right groups. |
| Bottom-right  | −, %, +, Fit                           |                                                                                                 |
| Toast lane    | 12 px above the dock                   | While a dock popover is open, toasts move to top-centre, 12 px below the inset.                 |

### 4.2 Board pill and top-right group

| Part       | Value                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pill       | Height 48, padding 4, gap 4; 1 × 20 px `border.subtle` dividers between the icon, name and menu groups                                                 |
| Logo       | 28 × 28, `radius.md`, purple brand tile (the only purple in the pill)                                                                                  |
| Board name | `type.boardName` 16/24 · 500, `text.primary`, max width 240 with ellipsis; rename in place                                                             |
| Save state | Dot and text with **no fill** (measured p7): 8 px `status.success` dot, `type.caption` `text.secondary`. Drop the `surface.successSubtle` pill.        |
| Top right  | Search, Comments, People icon buttons. **Share** filled `action.primary` on shared boards. On local boards Export is a ghost button with a label (P2). |

### 4.3 Dock and tool buttons

Dock: height 48, padding 4, gap 2, groups separated by 1 × 24 px `border.subtle` dividers:
[Select] | [Sticky, Text, Shape, Pen, Connector, Comment] | [More].

| State          | Visual                                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Default        | 40 × 40, transparent, icon `text.primary`                                                                               |
| Hover          | `action.ghostHover` fill, 120 ms                                                                                        |
| Pressed        | `border.subtle` fill while the pointer is down                                                                          |
| Selected       | `surface.primarySubtle` fill, icon `action.primary`. **Remove the underline bar**: fill and colour are enough (5.01:1). |
| Keyboard focus | 2 px `focus.ring`, 2 px offset, `:focus-visible` only. Coexists with Selected.                                          |
| Unavailable    | Icon at 40% opacity, `aria-disabled`, tooltip gives the reason                                                          |

Tooltip: `surface.inverse`, `radius.sm`, padding 4 × 8, `type.tooltip`, name then a `kbd` chip
(`rgba(255,255,255,0.16)` fill, `type.kbd`, height 16, padding 0 × 4). Delay 400 ms for the
first, 0 ms while moving between buttons within 300 ms. Placement: above the dock, 8 px.

### 4.4 Menus and popovers

| Part      | Value                                                                                                                |
| --------- | -------------------------------------------------------------------------------------------------------------------- |
| Container | Radix, padding 4, min width 200, `radius.lg`, `shadow.overlay`                                                       |
| Row       | 40 px, `type.body` · 400, 16 px icon with 12 px gap, shortcut right-aligned in `type.caption` `text.secondary`       |
| States    | Highlight `action.ghostHover` with `radius.md`; checked: trailing `action.primary` check; destructive: `text.danger` |
| Separator | 1 px `border.subtle`, 4 px vertical margin                                                                           |

### 4.5 Selection bar

Height 48 (40 px buttons, padding 4), `radius.lg`, `shadow.float`. Centred over the selection
bounds, 12 px above them. It flips below when it would come within 64 px of the top or overlap
the board pill. It moves with the camera and hides during a drag, coming back on release.

Contents, icon-only with tooltips: **Fill** (a 20 px circle of the current colour, 1 px
`rgba(41,39,53,0.16)` inner ring; half-filled when mixed), **Text size** (Aa), **Align**,
divider, **Details** (cards and plugins only), **More** (⋯). A button shows Selected while its
popover is open. A mouse click never leaves a focus ring.

**More** holds Duplicate, Move to frame, Connect to…, Bring forward, Send backward, Lock,
**Position and size…** (an inline 2 × 2 grid of X, Y, W, H number fields, 32 px tall), and
Delete.

### 4.6 Colour picker (Fill popover)

Popover of 240 px with padding 12. Header row: the current colour name in `type.bodyStrong`
("Yellow", sentence case, not uppercase), or "Custom · #152237". Then a grid of 6 columns:
11 named swatches and a **+** custom cell. Swatches are 24 px circles in 32 px cells with a
1 px `rgba(41,39,53,0.12)` inner ring. Selected: a 2 px `action.primary` ring at a 2 px
offset, plus a check glyph in `text.primary` or `text.onPrimary` by contrast. Recent custom
colours follow as a second row under a `type.label` "Recent". Choosing **+** swaps the grid in
place for a hue and saturation area (160 tall), a hex field (`border.control`, 32 px), and
**Apply** (primary, small) and **Cancel** (ghost). The hue area also takes arrow keys, and the
hex field is its non-drag alternative. Arrow keys move through the grid, Enter applies, Escape
returns to the Fill button. The phone sheet uses the same grid with 44 px cells and 28 px
swatches (guide p13).

### 4.7 Inspector (property panel)

Opens automatically for cards and plugin objects (product p7). **It is not used for stickies,
shapes or text.** If the user closes it, reselecting the same object does not reopen it until
they choose **Details**; selecting a different card opens it as usual. One inspector at a time:
a multi-selection shows shared fields under the heading "3 cards", never stacked panels.

| Part          | Value                                                                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Frame         | Width 320, top 68, right 12, `radius.lg`, `shadow.float`. Internal padding 16.                                                                                                                         |
| Header        | Title `type.title` 18/24 · 600. Record ID in `type.metadata` `text.secondary` above it. Close icon button 32. Lock as an icon toggle in the header, not a full-width button.                           |
| Field label   | `type.label` 11 px · 500 uppercase (measured p7), `text.secondary`, 4 px above the value.                                                                                                              |
| Field         | Height 36, `surface.panel`, 1 px `border.control`, `radius.md`, padding 0 × 10, `type.body` · 400. Hover: border `text.secondary`. Focus: 2 px `focus.ring`, border hidden. Multiline grows 3–8 lines. |
| Groups        | 16 px between fields, 24 px between groups, a 1 px `border.subtle` rule between groups.                                                                                                                |
| Command field | Read-only value plus a ghost button: "Column · Backlog [Move to]" on one row.                                                                                                                          |
| Checklist     | Radix checkbox, 16 px box, `radius.sm`, `border.control`; checked is filled `action.primary` with a white check. Rows 32 px. No fieldset border.                                                       |
| Remote edit   | Field outline 1.5 px `presence.n` and the chip "Yuki · phone" (measured p7).                                                                                                                           |

### 4.8 Board outline

Panel width 300, same frame as the inspector, top-left zone. Header: "Board outline" in
`type.title`, then Present (ghost button with a play icon) and Close (icon). Search: 36 px,
`surface.sunken` fill, no border, 16 px search icon, `radius.md`; it is focused on open but
shows the ring only for keyboard focus. Rows are 36 px, single-line: a 16 px type icon in place
of the "Sticky note:" prefix and the second "Sticky note" or "Frame" line, then the name in
`type.body` 400. Frame rows are 500 with a disclosure chevron. Children are indented 20 px with
no vertical rule. Type and position stay in the accessible name (Q-03). The jump arrow shows
only on row hover or focus; the whole row is the jump target. Active row:
`surface.primarySubtle`. "Outside sections" is a `type.label` group header.

### 4.9 Toasts, empty state, dialogs

| Component   | Value                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Toast       | `surface.inverse`, `radius.md`, height 40, padding 16 left and 4 right, `type.body` in `text.onInverse`. Action in `text.linkOnInverse` 14/20 · 500, 32 px close icon. Max width 400; at most 2 stacked, newest at the bottom. Focus ring 2 px `text.linkOnInverse`. `aria-live="polite"`; failures `assertive` and persistent (guide p5).                                                       |
| Empty state | No card. Centred between the top and bottom zones: hint "Start with a sticky, or pick an example." 14/20 `text.secondary`, 12 px gap, three 36 px pill chips 8 px apart: **Add a sticky** (filled `action.primary`), **Add object** and **Choose example** (`surface.panel`, 1 px `border.default`), each with an icon. Literal strings kept (Copy table). Gone on the first object (guide p17). |
| Dialog      | `radius.xl` 16, `shadow.overlay`, `scrim`, padding 24. Widths 400 / 560 / 720, at most 100vw − 32. Title `type.title`; footer right-aligned, 8 px gap, primary last; 32 px Close 16 px from the top-right. Focus trapped and restored.                                                                                                                                                           |

### 4.10 Export panel (`board.export`)

Medium dialog. Left column: a preview of 280 × 200 on `surface.sunken` (checkerboard of
`surface.sunken` and `surface.panel` 8 px squares when Transparent is on). Right column:

| Control  | Construction                                                                                          |
| -------- | ----------------------------------------------------------------------------------------------------- |
| What     | Segmented control, 36 px: Selection · Section · Whole board                                           |
| Format   | Segmented control: PNG · SVG · Editable file                                                          |
| Scale    | Segmented control: 1× · 2× · 3× (PNG only)                                                            |
| Options  | Radix switches, 20 × 36, label on the left: Transparent background, Include grid, Include discussions |
| Warnings | `surface.warningSubtle` box, `radius.md`, warning icon, `text.warning` text, a **Show objects** link  |
| Footer   | **Copy** (secondary) then **Download** (primary)                                                      |

Segmented control: track `surface.sunken`, padding 2, `radius.md`; selected segment
`surface.panel` with `shadow.raised` and `text.primary` 500. Below 600 px, stack the preview
on top.

### 4.11 Shortcut sheet

| Part    | Value                                                                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Opening | `?` (Shift + /), and "Keyboard shortcuts" in the board menu. Large dialog with a 36 px search field.                                             |
| Layout  | Two columns of groups: Tools, Edit, Selection, View, Navigation. Group heading `type.label`. Rows 32 px, action in `type.body`, keys right.      |
| Key     | `kbd` chip: height 22, min width 22, padding 0 × 6, `surface.sunken`, 1 px `border.subtle`, `radius.sm`, `type.kbd`. ⌘ on Apple, Ctrl elsewhere. |
| Source  | Generated from `tools` in `chrome-actions.ts` through `activeShortcut`, so host overrides show and disabled shortcuts are omitted.               |

---

## 5. Phone and tablet

**Phone (< 600 px).**

- Header: a floating pill at the 8 px inset (not a full-width bar): outline icon, title in
  16/24 · 500 with an ellipsis, and the save dot (accessible name "Save state"). At top right,
  Share or Export as a 44 px icon button. Today "Export" sits flush against the top-right edge
  with no inset (`notification-undo-390.png`).
- Dock: `radius.xl`, 8 px from the sides and above `env(safe-area-inset-bottom)`, height 64.
  It has 4 equal cells **with no borders**: a 24 px icon over `type.dockLabel`, each at least
  44 × 52. Selected: `surface.primarySubtle` fill, `radius.md`, icon and label in
  `action.primary`. Fit floats 8 px above the dock at the right.
- Selection: in place of the anchored bar, a 52 px action bar sits 8 px above the dock (Edit,
  Fill, Move to frame, More), so it is never clipped by the notch or the keyboard.
- More tools sheet: section headings "Create" and "View" in `type.label`. Create is a 4-column
  grid of 72 px tiles: transparent, no border, `radius.lg`, a 24 px icon over `type.dockLabel`,
  `action.ghostHover` when pressed. View has the Dots, Lines and None segmented control at 44 px,
  then Snap to grid as a switch row, then Undo and Redo as the last row of two 44 px ghost
  buttons (as today).
- Sheets: top radius 16, `shadow.overlay`, grab handle 36 × 4 in `border.default`, 8 px from the
  top, and three heights (peek, half, full). Non-drag path: tapping the handle steps to the next
  height, and Back or Done closes. The footer with Done is pinned above the keyboard through
  `visualViewport`.
- Toasts: full width less 16 px, 8 px above the dock (or above the action bar when present).
  They never overlap the dock (P5).

**Tablet (600–1023 px).** Desktop layout with 44 px targets: dock 52 tall, selection bar 52,
menu rows 44. People collapses to one button. One panel at a time: opening the outline closes
the inspector. The inspector is an overlay of 320 px from the right, with the canvas panning so
the selection stays clear of it.

Not verified: touch, safe-area, keyboard and IME behaviour need physical devices (CLAUDE.md).

---

## 6. Motion

| What                               | Duration           | Easing     | Property                                   |
| ---------------------------------- | ------------------ | ---------- | ------------------------------------------ |
| Button hover and press             | 120 (`fast`)       | standard   | background, colour                         |
| Tooltip in / out                   | 120 / 80           | enter/exit | opacity                                    |
| Menu or popover in                 | 120                | enter      | opacity, scale 0.97→1 from the anchor      |
| Selection bar appear               | 120                | enter      | opacity, translateY 4→0                    |
| Panel (outline, inspector) open    | 200 (`standard`)   | enter      | opacity, translateX ±8→0                   |
| Sheet open / close                 | 240 (`sheet`)/ 200 | enter/exit | translateY                                 |
| Toast in / out                     | 200 / 120          | enter/exit | opacity, translateY 8→0                    |
| Sticky placed                      | 160                | enter      | scale 0.94→1 about its centre              |
| Sticky lift / drop                 | 120                | standard   | shadow (Konva tween)                       |
| Camera (Fit, outline jump, search) | 280 (`camera`)     | standard   | camera x, y, zoom                          |
| Remote cursor                      | 80 linear          | linear     | interpolated position between updates      |
| Selection outline, handles, hover  | 0                  | none       | Never animated; they must track the object |

Reduced motion: every duration is 0, fades included (Q-06).

---

## 7. Before and after

1. **Duplicated sticky** (`notification-undo-1100.png`). _Before:_ two flat yellow boxes with a
   grey hairline. The selected one has a bare purple rectangle and no handles. "More" shows a
   purple focus ring after a mouse click. An inspector the user never asked for shows a grey
   Body well, the colour choice (full-width rows here, a swatch grid since task 123), a
   full-width Lock button and a grey "POSITION AND SIZE" bar. A white toast blends into the
   chrome. _After:_ borderless stickies with `shadow.canvas.sticky`. Selection is a white halo, a
   2 px purple ring and four 8 px handles. The selection bar is icon-only with a filled swatch
   for Fill. No inspector opens. The toast is dark, with "Undo" in `text.linkOnInverse`.
2. **Empty board** (`empty-board-1100.png`). _Before:_ a floating card with three stacked
   full-width buttons, which reads as a modal blocking the canvas. _After:_ a one-line hint and
   three pill chips sitting directly on the dotted canvas. Only "Add a sticky" is filled.
3. **Custom colour** (`color-custom-desktop.png`, `color-sticky-dark.png`). _Before:_ the browser
   colour input, a default-styled hex field and "Apply colour" or "Cancel" buttons, with two
   inspectors stacked for two stickies, an uppercase "YELLOW" floating beside the grid and the
   selected swatch shown only as a check on white. _After:_ one Fill popover on the selection
   bar. The name "Yellow" heads a 6-column grid, the selected swatch has a ring, and **+** swaps
   in a styled hue area and a hex field. No inspector.
4. **Outline and frames** (`/tmp/blanco-task122-evidence/outline-1440.png`). _Before:_ the
   "Planning" frame is a square grey rectangle with its title inside, so it reads as a
   wireframe, and the sticky inside it touches the frame edge. Outline rows are two lines tall,
   in bold, and repeat the type ("Sticky note: Alpha beta" over "Sticky note"). The search field
   shows a purple ring on open, and Present is a bordered browser-like button. _After:_ a white
   frame with an 8-unit radius, a 1 px `border.default` edge and the title outside in 13/18 · 500. Outline rows are 36 px, one line, regular weight, with a type icon, chevrons, and
   arrows only on hover.
5. **Phone** (`notification-undo-390.png`, `phone-390-more-tools.png`). _Before:_ the toast
   sits on top of a row of controls just above the dock, the dock cells and More tiles are
   bordered boxes, and Export sits flush against the screen edge. _After:_ borderless dock cells with a primary-subtle
   selected state, a 4-column tile grid without borders, and the toast 8 px above the dock. The
   header is a floating pill with a 44 px Share or Export icon.

`kanban-inspector.png` follows 4.7: bordered white fields, a Radix checklist, and "Column ·
Backlog [Move to]" on one row.

---

## 8. Implementation order

Ordered by visual gain for effort. Each step needs `runtime-verify` evidence.

| #   | Change                                                                                                                                                               | Files                                                                                                                                                                                                                      |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Tokens from section 2 and the contrast pairs                                                                                                                         | `docs/design/tokens.json`, then `node tools/design/generate-theme.mjs` (`packages/theme/src/tokens.ts`), `tools/design/contrast.test.js`                                                                                   |
| 2   | Sticky: no stroke, radius, shadow, footer in `text.primary`; export parity                                                                                           | `packages/konva/src/painters.ts`, `packages/export/src/svg.ts`, `packages/export/src/png.ts`                                                                                                                               |
| 3   | Selection halo, ring, handles, hover, marquee, handle hit areas                                                                                                      | `packages/konva/src/stage.ts`, `packages/konva/src/hit-test.ts`, `packages/editor/src` (resize commands)                                                                                                                   |
| 4   | Purple discipline and weights: drop the save pill fill, ghost Export, no underline, `:focus-visible` only, 400/500 weights; menus, tooltips and popovers per 4.3–4.4 | `packages/react/src/chrome-styles.ts`, `packages/react/src/ui/styles.ts`, `packages/react/src/ui/button.tsx`, `ui/menu.tsx`, `ui/tooltip.tsx`, `ui/popover.tsx`, `plugins/kanban/src/styles.ts`                            |
| 5   | Selection bar: icon-only, Fill swatch, Details, More with position and size; inspector off for stickies; no reopen after close                                       | `packages/react/src/selection-bar.tsx`, `packages/react/src/color-picker.tsx`, `packages/react/src/panels.tsx` (holds today's sticky inspector and "Position and size")                                                    |
| 6   | Toasts on `surface.inverse` and the zone rules                                                                                                                       | `packages/react/src/notify.tsx`, `packages/react/src/board-chrome.tsx`, `packages/react/src/phone-layout.ts`                                                                                                               |
| 7   | Empty state chips                                                                                                                                                    | `packages/react/src/empty-board.tsx`                                                                                                                                                                                       |
| 8   | Frames, connectors, shapes, text, pen, image painters; presence cursors and remote selection                                                                         | `packages/konva/src/painters.ts`, `packages/konva/src/stage.ts`, `packages/konva/src/presence-overlay.ts`, `packages/react/src/presence-ui.tsx`, `packages/react/src/connector-gesture.ts`, `packages/export/src/svg.ts`   |
| 9   | Inspector fields, kanban checklist, Radix form controls                                                                                                              | `packages/react/src/panels.tsx`, `packages/react/src/ui/`, `plugins/kanban/src/inspector.tsx`, `plugins/kanban/src/views.tsx`                                                                                              |
| 10  | Outline panel                                                                                                                                                        | `packages/react/src/board-sections.tsx`, `packages/react/src/section-list.tsx`, `packages/react/src/sections-styles.ts`                                                                                                    |
| 11  | Phone dock, More tools, action bar, header pill                                                                                                                      | `packages/react/src/phone-toolbar.tsx`, `packages/react/src/phone-sheet.tsx`, `packages/react/src/phone-styles.ts`                                                                                                         |
| 12  | Export dialog and shortcut sheet                                                                                                                                     | `apps/demo/src/index.tsx` (today's "Export PNG or SVG" entry), `packages/export/src`, `packages/react/src/ui/dialog.tsx`, a new shortcut sheet in `packages/react/src` fed by `chrome-actions.ts` and `board-shortcuts.ts` |
| 13  | Lines grid minor and major                                                                                                                                           | `packages/konva/src/grid-layer.ts`                                                                                                                                                                                         |
| 14  | Motion tokens and reduced motion                                                                                                                                     | `packages/react/src/ui/styles.ts`, `packages/konva/src/stage.ts` (camera tween)                                                                                                                                            |

Checks that stop regressions (P6, `correction-to-check`): a test that fails if any
`packages/react` or `plugins/*/src` style object sets `fontWeight` above 600 or 600 below 18 px.
A test that fails when `packages/react`, `plugins/*/src` or `apps/demo` renders an `<input>`,
`<select>` or field group outside the shared `ui/` components (a `<fieldset>` inside them keeps
its grouping semantics). A contrast pair for every new colour (step 1).

Feature IDs touched: `board.canvas`, `board.toolbar`, `board.inspector`, `board.sections`,
`board.export`, `board.connect`, `collab.presence`, `collab.sync-status`, `plugin.kanban`.

---

## 9. Proposed relaxations (separate; not assumed above)

1. **Presence palette.** `presence.1` equals `action.primary`, so a remote member's selection
   can look like your own at a glance. The guideline handles this with shape. A cleaner fix is
   to start remote members at `presence.2` and use `presence.1` only when more than five people
   are present. This changes a measured assignment order (p7 Ian), so it needs the owner.
2. **Inspector remembers Close.** The hands-on review found the inspector reopening on every
   card selection tiring. Product p7 says selecting a card opens the sidebar, so the main
   guideline only suppresses reopening for the same object. A per-session "keep closed until
   Details" preference would go further and needs the owner to relax p7.
3. **Menu row height.** Guide p5 sets 40 px rows. Miro and FigJam use about 32–36 px on desktop
   with a fine pointer. Allowing 36 px menu rows at ≥ 1024 px with a fine pointer would tighten
   the menus without affecting touch, where 44 px still applies.
