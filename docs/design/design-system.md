# Design system

Working draft. [R-28](../specs/revisions.md#r-28-whiteboard-guide-adoption) adopts the
[Whiteboard UI Design Guide](guide/whiteboard-ui-guide.txt) over several rounds. R-27 B–D retain
Radix, the UI fonts and Lucide. R-14 and R-16 record token and grouping decisions. The
[guide backlog](../specs/guide-backlog.md) records implementation status and source conflicts.

The product spec shows the design through ten mockups (product p7, p8, p14 to p21, rendered in this
directory) and one sentence of visual direction (Q-01). This file turns that into rules an
implementer can follow. Each rule is marked:

- **spec**: stated in the source, with its page.
- **measured**: read off the mockups.
- **proposed**: new. Nothing in the source decides it.

Machine-readable values are in [`tokens.json`](tokens.json). `tools/design/contrast.test.js` checks
them on every `npm test`.

The Figma file [Blanco screens](https://www.figma.com/design/ANZDjg7sGnoExi3Juw4u3n) holds an
editable copy of this design system: `tokens.json` as variables, the type ramp and shadows as
styles, the Lucide icons and the app chrome as components. It also redraws the shipped demo's
screens on desktop and phone (see [`screens.md`](screens.md#figma)). It was built from `main` at
b32eb0f on 2026-12-20 and is not kept in sync. Where it differs from this file or `tokens.json`,
these files govern.

## Principles

| Principle                                                           | Basis                                 |
| ------------------------------------------------------------------- | ------------------------------------- |
| The board is the content. Chrome stays neutral and thin.            | spec, Q-01 "neutral dotted workspace" |
| Purple is the primary action and the local user's own selection.    | measured, p7 to p21                   |
| Never rely on colour alone. Every state has a shape, icon or label. | spec, Q-01, Q-05, product p7          |
| Desktop and phone run the same commands through different surfaces. | spec, product p28                     |
| Every drag has a non-drag path.                                     | spec, Q-06                            |
| Say what is saved and what the user can do next.                    | spec, product p10, p25                |

## Colour

R-28 retains Blanco’s measured purple primary and sticky fills (guide p3). All colours are semantic tokens. Components never use a raw hex value. Hosts may override any
token (spec, product p13), and an override must still pass the contrast pairs in `tokens.json`.

### Measured from the mockups

| Token                                | Value                             | Seen on                                           |
| ------------------------------------ | --------------------------------- | ------------------------------------------------- |
| `text.primary`                       | `#292735`                         | All text                                          |
| `text.secondary`                     | `#676478`                         | Sub-labels, inspector field labels                |
| `action.primary`                     | `#6650c7`                         | Share button, selection outline, active tool icon |
| `surface.primarySubtle`              | `#eee9ff`                         | Active tool background, plan chip                 |
| `status.success`                     | `#167465`                         | "Synced" dot, Yuki's caret, "Yes" label           |
| `surface.successSubtle`              | `#dff3eb`                         | Status chip, available rack slot                  |
| `status.warning`                     | `#c47f1d`                         | Dashed maintenance-clearance outline (p21)        |
| `surface.canvas`                     | `#f8f7fb`                         | Board background                                  |
| `surface.panel`                      | `#ffffff`                         | Header, inspector, cards                          |
| `surface.sunken`                     | `#eeeef3`                         | Kanban column fill                                |
| `border.default`                     | `#d9d7e4`                         | Card and panel outlines                           |
| `border.strong`                      | `#78778c`                         | Connectors and arrowheads                         |
| `sticky.yellow` / `purple` / `green` | `#fff0b3` / `#eadbfa` / `#cdebdc` | Sticky notes (p15)                                |

### Proposed additions

| Token                                           | Value                | Why it is needed                                                                              |
| ----------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------- |
| `text.warning`                                  | `#8a5a14`            | The measured amber is 3.3:1 on white. It works as an outline, not as text.                    |
| `text.danger`, `status.danger`                  | `#b3261e`            | The mockups show no error. Rejections and storage failures need one.                          |
| `surface.warningSubtle`, `surface.dangerSubtle` | `#fbf0dc`, `#fbeae9` | Banner backgrounds                                                                            |
| `action.primaryHover`                           | `#5843b3`            | Hover and pressed state                                                                       |
| `action.ghostHover`                             | `#eeeef3`            | Ghost and icon button hover and pressed fill (R-27 working value, owner approval 2026-12-02). |
| `canvas.dot`                                    | `#d4d2df`            | Decorative Q-01 workspace texture (R-27 working value, owner approval 2026-12-02).            |
| `canvas.grid.line`                              | `#e0dee9`            | Major grid line every fourth interval (64 canvas units at 100% zoom).                         |
| `presence.3` to `presence.6`                    | see tokens           | The mockups show two collaborators. C-07 needs more.                                          |

| R-29 colour             | Value     | Use                                                                        |
| ----------------------- | --------- | -------------------------------------------------------------------------- |
| `surface.inverse`       | `#292735` | Dark backing for toasts, tooltips and keyboard shortcut chips.             |
| `text.onInverse`        | `#ffffff` | Ordinary text on inverse surfaces.                                         |
| `text.linkOnInverse`    | `#c4b8ff` | Toast actions such as Undo and focus rings on inverse surfaces.            |
| `text.onCustomLight`    | `#000000` | Fallback ink on custom fills.                                              |
| `border.control`        | `#858398` | Identifies empty inputs, checkboxes, radios and the custom swatch.         |
| `selection.halo`        | `#ffffff` | White flanks around local selection and an inner halo on remote selection. |
| `selection.marqueeFill` | `#6650c7` | Decorative shading inside the marquee at 8% opacity.                       |
| `scrim`                 | `#292735` | Decorative modal backdrop at 32% opacity.                                  |
| `canvas.grid.lineMinor` | `#ecebf2` | Minor grid lines at 16-canvas-unit intervals at 100% zoom.                 |

Rules:

- `#78778c` (`border.strong`) is 4.4:1 on white. Use it for lines and icons, never for text.
- `border.default` is 1.4:1 on white. A card edge may use it. A control whose boundary is the only
  thing identifying it (an empty input, an unchecked box) uses `border.control`.
- Assign remote presence colours from `presence.2` in join order (R-29). Use names or initials
  to distinguish members when colours repeat. A remote selection has a thinner outline, a name
  tag and no handles.
- The measured amber `status.warning` is 3.1:1 on the canvas and below 3:1 on `surface.sunken`
  (2.8) and on a yellow sticky (2.9). Use it for icons and fills on `surface.panel`. Outlines
  drawn over board content use the proposed darker `outline.warning`. On p21 the dash pattern, not
  the colour, is what identifies the clearance envelope.
- `text.secondary` is below 4.5:1 on the three `accent.*` colours (3.8 to 4.2). Text on an accent
  uses `text.primary`.
- The current backdrop uses `canvas.dotSize` and `canvas.dotSpacing`. The R-28 grid defaults
  are defined in [Canvas grid](#canvas-grid).
  `canvas.dot` is exempt from the 3:1 graphic contrast check because the texture conveys no
  state, control boundary or action (Q-01).
- No dark theme in v1. Tokens are semantic so one can be added without touching components.

## State language

Q-01 requires selection, focus, read-only, lock and warning to differ by shape or label. The
mockups draw selection only. The rest is proposed.

| State                          | Visual                                                                                              | Non-colour cue                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Selected by me                 | 2 px solid `action.primary` outline with 1 px `selection.halo` flanks                               | Resize handles on editable objects                            |
| Selected by someone else       | 1.5 px presence outline with an inner halo and no handles                                           | Name tag at the top-left corner, always visible               |
| Keyboard focus                 | 2 px `focus.ring` offset 2 px outside the element                                                   | Offset gap distinguishes it from selection                    |
| Hover (desktop only)           | 1 px `border.strong` outline                                                                        | Cursor change. Never the only cue (A-08).                     |
| Locked                         | Lock icon at the top-right corner whether or not it is selected. When selected, handles are dimmed. | Lock icon                                                     |
| Read-only board (viewer)       | Creation dock keeps Select and access to Hand                                                       | "View only" chip by board identity                            |
| Comment-only board (commenter) | Creation dock also keeps Comment                                                                    | "Comment only" chip by board identity                         |
| Warning                        | 1.5 px dashed `outline.warning` outline                                                             | Dash pattern, warning icon and a text reason in the inspector |
| Error or rejected              | 1.5 px solid `status.danger` outline                                                                | Error icon and a text reason with an action                   |
| Missing plugin                 | Hatched fill inside the object's bounds                                                             | Plugin name and version as text (P-05)                        |
| Pending sync                   | No change to the object                                                                             | One save-state chip gives the count (C-06, product p10).      |
| Remote edit in progress        | Field outlined in the editor's presence colour                                                      | "Yuki · phone" label (measured, p7)                           |
| Drop target                    | `surface.primarySubtle` fill                                                                        | Insertion line (measured, p16)                                |

## Typography

Type roles are proposed at 100% zoom. The existing roles remain available.

| Role           | Size / line height · weight | Use and basis                                                                                                     |
| -------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `title`        | 18 / 24 · 600               | Panel titles (proposed, guide p3).                                                                                |
| `boardName`    | 16 / 24 · 500               | Board name in the floating identity (TASK-124a).                                                                  |
| `button`       | 14 / 20 · 500               | Button labels (proposed, guide p3. TASK-124a).                                                                    |
| `note`         | 16 / 24 · 400               | Sticky and initial text block text (proposed, guide pp3, 6).                                                      |
| `metadata`     | 12 / 16 · 400               | Creator footers on stickies use `text.primary`; timestamps on panels can use `text.secondary`.                    |
| `label`        | 11 px · 500, uppercase      | Inspector field labels (measured style, product p7. TASK-124a).                                                   |
| `caption`      | 12 px · 400                 | Existing sub-labels and attribution.                                                                              |
| `body`         | 14 px · 400                 | Existing default UI text.                                                                                         |
| `bodyStrong`   | 14 px · 500                 | Existing card titles and inspector values (TASK-124a).                                                            |
| `heading`      | 20 px · 600                 | Existing canvas section names and dialog titles (TASK-124a).                                                      |
| `display`      | 28 / 36 · 600               | Start and shared-board page titles (TASK-173, accepted with #55).                                                 |
| `button.phone` | 16 px · 500                 | Phone text actions in sheets, dialogs and forms. Dock, toolbar, selection and tile labels retain their own roles. |
| `input.phone`  | 16 px · 400                 | Phone text inputs (proposed).                                                                                     |

| R-29 type role                                  | Size / line height · weight              | Use                                          |
| ----------------------------------------------- | ---------------------------------------- | -------------------------------------------- |
| `tooltip`                                       | 12 / 16 · 500                            | Tooltip label                                |
| `kbd`                                           | 11 / 16 · 500                            | Keyboard shortcut chip with tabular numerals |
| `frameTitle`                                    | 13 / 18 · 500                            | Outside frame title in screen pixels         |
| `dockLabel`                                     | 11 / 14 · 500                            | Phone dock and tile labels                   |
| `canvas.s`, `canvas.m`, `canvas.l`, `canvas.xl` | 14 / 20, 16 / 24, 24 / 32, 36 / 44 · 400 | Canvas text sizes. Medium matches `note`.    |

Most UI text is 400, emphasis is 500, and 600 is reserved for panel headings.

**Proposed working stack (R-27 C, owner approved 2026-12-02).** Use `font.ui` for UI text.
The demo self-hosts Inter for Latin and Noto Sans TC for Traditional Chinese. Canvas objects
keep their existing font.

```text
"Inter", "Noto Sans TC", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang TC", sans-serif
```

Constraints:

- The UI and every board font must render Traditional Chinese (spec, U-03 acceptance text).
- Fonts needed offline must be in the cache manifest before “Ready offline” is shown (spec, arch
  p3 ADR-02, arch p12). Canvas fonts must remain available to SVG and PNG export. TASK-108
  verifies the self-hosted UI fonts, Traditional Chinese rendering and offline loading while
  preserving the canvas export constraint.
- Phone inputs are at least 16 px so the browser does not zoom the page on focus (proposed).
- Layout must survive browser zoom and large system fonts with Done still reachable (spec, Q-05).

## Layout

### Shell

**Proposed defaults under R-28 (guide pp1, 7–8).** Float a board pill at the top left with
Board outline, the in-place board title and one save state. Float People and Share at the top
right. Keep a horizontal creation dock at bottom centre, Undo and Redo at bottom left, and
zoom controls (−, %, +, Fit) at bottom right. Anchor Fill, Type, Align and More to the selection.
Flip the style bar below the selection near the top edge (guide pp1, 5, 13).

Keep the right inspector for card and plugin fields (spec, product p7). Keep Fit and the
selected object in view when a panel opens (proposed, guide p7). See
[board.header](screens.md#boardheader) for action locations.

### Creation dock (R-16)

**Proposed grouping under R-28 (guide pp1–2, 5–8).** Keep Select and Sticky in fixed positions.

| Position | Entry     | Shortcut and grouping                                                                          |
| -------- | --------- | ---------------------------------------------------------------------------------------------- |
| 1        | Select    | `V` (spec).                                                                                    |
| 2        | Sticky    | `N` (spec).                                                                                    |
| 3        | Text      | `T` (spec).                                                                                    |
| 4        | Shape     | `R` (proposed). Rectangle, ellipse and diamond.                                                |
| 5        | Pen       | `D` (proposed). Freehand drawing.                                                              |
| 6        | Connector | `C` (proposed). Straight or elbow.                                                             |
| 7        | Comment   | `M` (proposed). Requires comment capability and permission.                                    |
| 8        | More      | Hand (`H`, spec), Image, Section, templates, library items and plugin objects where available. |

Show name and active shortcut on hover and keyboard focus (spec, product pp7, 13).
Single-use tools return to Select after placement or initial editing (proposed, guide pp2, 6,
10). Pen stays active until Done or Escape (guide pp6, 8). Preserve consecutive sticky
placement (spec, E-03) via a repeat action or mode.

### Breakpoints

| Width           | Proposed layout (guide pp7–9)                                                                                                                                                                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ≥ 1024 CSS px   | Dock at bottom centre, separate history and zoom groups, right inspector and a side panel for threads.                                                                                                                                                                                                  |
| 600–1023 CSS px | Replace the avatar stack with a People button. Allow one panel at a time. Use 44 × 44 CSS px controls.                                                                                                                                                                                                  |
| < 600 CSS px    | Header shows Board outline, title and Share where available. Use the Select, Sticky, Comment, More, Undo and Redo dock (Comment on signed-in shared boards; icon-only Undo and Redo below 360 CSS px). Keep Fit above the dock. Properties and threads open in sheets. Adapt to short landscape height. |

Keep 44 × 44 CSS px targets on phone (spec, Q-02 and hard rule 12) and coarse-pointer layouts
(proposed, guide p5). Verify 360, 390, 768 and 1440 CSS px (spec, product p25). Add 320 and
430 CSS px and short landscape checks (proposed, guide p9).

### Phone creation dock

**Proposed (guide pp8–9, TASK-124a).** More opens one sheet labelled “More tools” with Text,
Shape, Connector, Pen, Hand, available Insert actions and View settings. Tiles use
`surface.sunken`, no border, `radius.lg` and a 24 px icon over a 12 px label. Dock cells are
borderless, keep 44 px targets, and show the selected tool on `surface.primarySubtle`. Back is a
chevron icon button. On phone the save state is a status dot whose accessible name remains “Save
state”. View contains Grid and Snap
to grid. Keep existing board actions reachable and close the sheet before opening another
panel or choosing a tool. Choosing Pen exposes Done. Keep the dock, sheets and Done within
the safe area as the keyboard or browser changes the viewport.

### Empty board (TASK-124a)

A borderless hint in `text.secondary` at 14/400 sits above three horizontal chip buttons. Chips
carry an icon and a label, use `radius.pill` and are 36 px tall. Only “Add a sticky” is filled; the
other choices are quiet.

In Select, one finger pans on empty canvas and moves a selected object when dragged on it.
Two fingers navigate without moving objects or drawing (spec, product p8). “Select multiple”
replaces the dock with the count, Done, Arrange, Duplicate and Delete. Tap to toggle selection.
Long press enters the same mode. Done or Back keeps the selection (spec, product p8, arch p9).

### Phone (measured, p8)

```
┌──────────────────────────┐
│ Blanco  Title  ● Synced(I)│  source mockup header
├──────────────────────────┤
│                          │
│   canvas, stays visible  │
│                          │
├────────── ▬ ─────────────┤  grab handle
│ TR-46 · Walking time     │  object name   ┐
│ (In Review)              │  status chip   │ always visible while
│ Acceptance criteria      │  field label   │ the keyboard is open
│ ┌──────────────────────┐ │                │ (spec, product p8)
│ │ text▏                │ │  field, caret  │
│ └──────────────────────┘ │                │
│ ● Ian just moved this…   │  attribution   │
│                   [Done] │  Done          ┘
├──────────────────────────┤
│        keyboard          │
└──────────────────────────┘
```

- The sheet has three heights: peek (name and primary action), half, and full. Swipe down
  collapses one step (spec). Back exits one level (spec).
- With the keyboard open the sheet sits on top of the keyboard using the visual viewport, and
  respects the bottom safe area (spec, arch p7).
- The sheet body scrolls between the object name at the top and a sticky footer holding Done, so
  Done stays reachable with large system fonts and the keyboard open at 360 px (spec, Q-05).
- The sheet never covers the selected object. The camera pans so the object stays in the visible
  strip (proposed).

## Spacing

Use 4 px increments, 8 px between related controls, 16 px inside panels and 24 px between groups
(proposed, guide p3). Use 16 canvas units of padding inside the 160 × 160 sticky default. Wrap
text and grow the note downward as needed (proposed, guide pp6, 14).

| R-29 size token                                                       | Value                | Use                                                                                                    |
| --------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------ |
| `chrome.inset`, `chrome.gap`                                          | 12, 8 px             | Viewport inset and gap between floating surfaces                                                       |
| `dock.height`, `dock.heightTouch`, `dock.heightPhone`                 | 48, 52, 64 px        | Desktop, tablet and phone creation docks                                                               |
| `selection.outline`, `selection.outlineMember`                        | 2, 1 px              | Local selection and multi-select member strokes                                                        |
| `selection.handle`, `selection.handleHit`, `selection.handleHitTouch` | 8, 24, 44 px         | Handle square, fine-pointer and touch hit areas                                                        |
| `selectionBar.offset`                                                 | 12 px                | Space from selection bounds to the bar, with an 8 px minimum fallback                                  |
| `presence.outline`                                                    | 1.5 px               | Remote selection stroke                                                                                |
| `port`, `port.hit`, `port.hitTouch`                                   | 8, 24, 44 px         | Port dot and its fine-pointer and touch hit areas. Connector and pen hit bands use the same hit sizes. |
| `sheet.shortHeight`                                                   | 480 px               | Visual viewport height threshold for full-height editing sheets                                        |
| `radius.sticky`, `radius.frame`, `radius.shape`                       | 4, 8, 8 canvas units | Canvas corner radii                                                                                    |

## Shape and elevation

Use `radius.md` (8 px) on controls and `radius.lg` (12 px) on panels. Give floating controls a
thin `border.subtle` ring and a soft shadow. Keep canvas frames flat (proposed, guide p3).

| Token            | Shadow (proposed, R-27 working values) |
| ---------------- | -------------------------------------- |
| `shadow.raised`  | `0 1px 3px rgba(41,39,53,0.08)`        |
| `shadow.float`   | `0 4px 16px rgba(41,39,53,0.10)`       |
| `shadow.overlay` | `0 12px 32px rgba(41,39,53,0.16)`      |

| R-29 object shadow         | Value                                                           | Use                                                                                 |
| -------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `shadow.sticky`            | `0 1px 2px rgba(41,39,53,0.08), 0 4px 10px rgba(41,39,53,0.08)` | DOM previews and SVG                                                                |
| `shadow.canvas.sticky`     | `#292735`, opacity 0.14, blur 8, offset Y 3                     | Full-detail stickies and images at rest, including PNG. Distances are canvas units. |
| `shadow.canvas.stickyLift` | `#292735`, opacity 0.20, blur 20, offset Y 10                   | Sticky drag preview in canvas units                                                 |

## Motion

| R-29 motion token              | Value                     | Use                                                                                                           |
| ------------------------------ | ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `easing.standard`              | `cubic-bezier(0.2,0,0,1)` | Moving or resizing chrome                                                                                     |
| `easing.enter`                 | `cubic-bezier(0,0,0.2,1)` | Appearing surfaces                                                                                            |
| `easing.exit`                  | `cubic-bezier(0.4,0,1,1)` | Disappearing surfaces                                                                                         |
| `camera`                       | 280 ms                    | Camera glide                                                                                                  |
| `toastHold`, `toastHoldAction` | 5000, 8000 ms             | Toast reading time without and with an action. Hover pauses the timer. Reduced motion preserves reading time. |

## Screen versus canvas

Board objects and their text scale with zoom. Toolbars, focus rings, handles and hit areas use
fixed screen sizes (proposed, guide pp3, 9, 11. Larger phone port hit areas are spec, Q-02).
World coordinates are independent of view width and zoom (spec, arch p7).

## Canvas grid

**Proposed (guide p4).** Default to Dots on the neutral canvas (spec, Q-01). Offer Dots, Lines
and None in View. At 100% use a 16-canvas-unit interval, 1.5 CSS px dots in Blanco’s
`canvas.dot` (`#d4d2df`) and 1 CSS px lines in `canvas.grid.lineMinor`, using `canvas.grid.line` every fourth line, on
`surface.canvas`. Draw behind all content. Anchor the grid to the board origin. Keep marks
at fixed screen sizes and double the display interval as needed when the screen gap falls
below 12 px. At 50%, draw every second point.

Keep display and Snap to grid independent personal view preferences. Snap defaults off and
aligns an object’s top-left corner in 16-unit steps at every zoom. Freehand ink stays free.
Attached connector ends use ports and free ends may snap (guide p10). Hide the grid in Present
and PNG or SVG by default. Restore the editing preference on exit. Offer Include grid for
image export under existing export policy (spec, product p6, R-09). Grid preferences stay
outside portable scene data (spec, arch p4, product p6).

## Canvas fill and contrast

Closed shapes use None, Solid or Hatch. The opacity choices (25%, 50%, 75% and 100%) affect only
the fill. Hatching is spaced in board units. Keep the outline and label opaque and put a solid
patch behind hatch labels. Existing shapes infer None for a null fill and Solid for a stored
colour when the pattern is absent. Stickies stay solid and opaque.

For a custom colour, compare `text.primary` and `text.onPrimary` with the effective fill after
compositing its opacity over `surface.canvas`. Use the higher-contrast candidate when it meets 4.5:1 (Q-05).
If both fall below that threshold, use `text.onCustomLight`. Use the same rule on the canvas and in picture
exports. Recent custom colours are a browser preference and are omitted from scene files.

## Components

Use Radix in `packages/react` for menus, popovers, tooltips and dialogs. Style them through
`@blanco/theme` (accepted, R-27 B).

| Component                      | Behaviour and basis                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool button                    | 20 px glyph in a 40 × 40 CSS px desktop target. Default, Hover, Pressed, Selected, Keyboard focus and Unavailable are distinct. Pressed lasts while the pointer is down. Selection persists while the tool is active and can coexist with focus. Expose name and active state. Give unavailable actions a reason (proposed, guide p5. Tool names and states are spec, Q-03). |
| Primary and secondary buttons  | 40 px tall with 12 px side padding on desktop. Fill Share and outline Copy link. Secondary buttons use a `border.default` outline or ghost treatment; Close is an icon button everywhere. Keep the width while “Sending…” replaces the invite action (proposed, guide p5. TASK-124a).                                                                                        |
| Icon button and tooltip        | Name and shortcut on hover or focus. Use a 44 × 44 CSS px target on touch and tablet, with visible labels where space allows (proposed, guide pp5, 7. Phone size is spec, Q-02 and hard rule 12).                                                                                                                                                                            |
| Menu and colour picker         | Menus use 40 px desktop rows and 44 px touch targets. Colour pickers use a grid of 24 px circles, each with a name and tooltip. A check and the current name identify the choice. Arrows navigate, Enter applies and Escape returns focus (R-28, guide pp5, 13, Q-01, Q-04).                                                                                                 |
| Text field and dialog          | Persistent Email address label and a nearby role picker where room allows. Keep invalid text and show the error by the field. Trap focus in the dialog and restore it on close (proposed, guide p5. Focus management is spec, Q-04).                                                                                                                                         |
| Save status and notification   | One persistent save label with a non-colour cue. Use a brief notification after completion and offer Undo where supported. Announce save failures once and keep the reason and recovery action available until resolved (proposed, guide p5. Durability and recovery are spec, product pp10, 25, hard rule 8).                                                               |
| Avatar stack                   | Up to four and a remaining count on wide boards. On tablet use People (proposed, guide pp7, 16).                                                                                                                                                                                                                                                                             |
| Inspector field                | Uppercase label above value (measured, product p7). Phone uses a full-width sheet field.                                                                                                                                                                                                                                                                                     |
| Status chip                    | Pill with a semantic subtle fill and a text or shape cue (measured, product pp7–8. Distinct state cues are spec, Q-01).                                                                                                                                                                                                                                                      |
| Presence cursor                | Arrow with named tag (measured, product p7). Keep the name readable at screen size (proposed, guide p16).                                                                                                                                                                                                                                                                    |
| Port                           | 8 px dot and 24 px desktop hit area (proposed). Use 44 px on phone and offer a list for overlapping targets (spec, Q-02. Guide pp9, 11).                                                                                                                                                                                                                                     |
| Nudge and position             | Arrow keys and a visible position or nudge control serve the same command (spec, Q-06, product p8).                                                                                                                                                                                                                                                                          |
| Board outline and content view | Keyboard-navigable tree by section and ordinary DOM for selected object text and fields (spec, Q-03. Entry point proposed, guide pp1, 7, 9).                                                                                                                                                                                                                                 |
| Placeholder                    | Skeleton in the object's bounds (spec, product p4).                                                                                                                                                                                                                                                                                                                          |

### Icons

**Proposed working treatment (R-27 D, owner approved 2026-12-02).** Use Lucide
(`lucide-react`, ISC licence) in `packages/react` and `apps/demo`. Use `icon.size` (20 px)
and `icon.stroke` (1.75). TASK-107 adds the dependency and applies the icons.

## Interaction rules

| Rule                                                                                                               | Basis                     |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| Esc or Back exits in order: inner editor, tool, selection, panel.                                                  | spec, product p4, arch p9 |
| Opening a panel moves focus into it. Closing returns focus to the trigger.                                         | spec, Q-04                |
| Tab order is board identity and collaboration controls, tools, content, panel.                                     | spec, Q-04                |
| Shortcuts act on the focused board only.                                                                           | spec, D-05                |
| Inside a text editor, system text shortcuts win. During IME composition, Enter and Esc belong to the input method. | spec, E-05                |
| A drag shows a preview and commits once on release. Esc during a drag restores the start.                          | spec, E-02                |
| Announcements are sparing: state changes, not cursor frames.                                                       | spec, Q-04                |
| Under reduced-motion, follow-camera moves and sheet transitions are instant.                                       | spec, Q-06                |
| Thin lines have hit areas enlarged in screen pixels, not world units.                                              | spec, product p8          |

## Copy

Strings the spec gives literally. Use them as written. They are defaults and hosts may replace
them (product p13).

| String                                                                                                                                                                                                                       | Where                                                                                                                                                                                                                                                 | Page                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Line style; Colour; Width; Dash; Start arrow; End arrow                                                                                                                                                                      | Connector selection controls.                                                                                                                                                                                                                         | B08 [draft]                     |
| Thin; Medium; Thick; Solid; Dashed; Dotted; None; Arrow; Mixed                                                                                                                                                               | Line style values.                                                                                                                                                                                                                                    | B08 [draft]                     |
| Outline grey; Ink; Purple; Teal; Red; Amber; Rust; Blue; Plum; Olive                                                                                                                                                         | Connector stroke colours on desktop and phone. Each has at least 3:1 contrast on both the canvas and the panel.                                                                                                                                       | B08 [draft]                     |
| Toggle start arrow; Toggle end arrow; Change line style; Deleted connector; Deleted {count} connectors                                                                                                                       | Arrow commands, transaction history and connector deletion confirmation.                                                                                                                                                                              | B08 [draft]                     |
| Group; Ungroup                                                                                                                                                                                                               | Desktop selection actions, canvas context menu, command palette and keyboard shortcuts.                                                                                                                                                               | E-02, B06                       |
| Triangle; Star; Callout; Block arrow                                                                                                                                                                                         | Closed shapes in the Shapes menu, palette, inspector and outline.                                                                                                                                                                                     | X-08                            |
| Link…; URL; Link to object…; Remove link; Open link                                                                                                                                                                          | Add, remove or follow a link on a core object. Hover shows the destination.                                                                                                                                                                           | X-09                            |
| Link to URL…; No matching objects; Search objects; Save                                                                                                                                                                      | Filter the link destination list or save a URL.                                                                                                                                                                                                       | X-09                            |
| Enter an http, https or mailto URL of up to 2,048 characters.                                                                                                                                                                | The URL cannot be saved.                                                                                                                                                                                                                              | X-09                            |
| Linked object was removed                                                                                                                                                                                                    | The target of a same-board link has been deleted.                                                                                                                                                                                                     | X-09                            |
| Line; Arrow; Elbow arrow                                                                                                                                                                                                     | Connector presets in the Shapes menu and command palette.                                                                                                                                                                                             | X-08                            |
| Show dimensions; Resized to {width} × {height}; Created at {width} × {height}                                                                                                                                                | Rounded board units during desktop sizing. Announce once on release.                                                                                                                                                                                  | X-10 [draft]                    |
| Scroll wheel; Trackpad; Mouse                                                                                                                                                                                                | Personal View setting across all boards. Trackpad pans; modified wheel zooms. Mouse zooms; Shift pans sideways and Ctrl/Cmd pans vertically. Ctrl+wheel with a fractional deltaY or fewer than 50 pixel-mode units is treated as pinch in both modes. | X-07 [draft]                    |
| Minimap; Visible area from {x}, {y} to {x}, {y}                                                                                                                                                                              | Desktop zoom menu and keyboard overview. Shift+M toggles. Arrows pan one step, Shift+arrow pans ten.                                                                                                                                                  | X-03 [draft]                    |
| "Presets", "Pen presets", "Preset N: …"                                                                                                                                                                                      | Personal pen slots, e.g. "Preset 2: Medium · Red"                                                                                                                                                                                                     | [X-04][pen]                     |
| "Ink", "Red", "Blue", "Green"                                                                                                                                                                                                | Pen colour names                                                                                                                                                                                                                                      | [X-04][inks]                    |
| "Pen: preset 1/2/3"                                                                                                                                                                                                          | Command palette rows that switch to a pen slot                                                                                                                                                                                                        | [X-04][palette]                 |
| "Highlighter", "Highlighter colour", "Yellow", "Green", "Pink", "Blue"                                                                                                                                                       | Marker tool and its independent colour choices                                                                                                                                                                                                        | X-04                            |
| Eraser                                                                                                                                                                                                                       | Toolbar and phone More. Erase whole ink strokes.                                                                                                                                                                                                      | X-04                            |
| Placement colour                                                                                                                                                                                                             | Sticky and shape placement chips. Each kind recalls the most recent chip or fill chosen in the inspector or selection bar. Quick-add uses the source sticky.                                                                                          | X-15 [draft]                    |
| "1 command", "{n} commands"                                                                                                                                                                                                  | Count of available commands matching the palette query                                                                                                                                                                                                | X-02                            |
| "Command palette…", "Command palette", "Search board for '…'"                                                                                                                                                                | Board actions, phone More, and the final palette row                                                                                                                                                                                                  | X-02                            |
| "Canvas actions", "Copy as PNG", "Export selection…", "Could not copy the selection as PNG."                                                                                                                                 | Canvas context menu and clipboard failure                                                                                                                                                                                                             | X-14                            |
| "Bring forward", "Send backward", "Bring to front", "Send to back"                                                                                                                                                           | Layer shortcuts and palette                                                                                                                                                                                                                           | X-06                            |
| "Grow selection", "Shrink selection"                                                                                                                                                                                         | Size shortcuts and palette. Each step changes each unlocked object's box by 10% about its centre [draft].                                                                                                                                             | X-06                            |
| "Local document"                                                                                                                                                                                                             | Header, local board                                                                                                                                                                                                                                   | product p3                      |
| "Create shared copy"                                                                                                                                                                                                         | Share panel                                                                                                                                                                                                                                           | product p3                      |
| "Saved locally"                                                                                                                                                                                                              | Save state                                                                                                                                                                                                                                            | product p10                     |
| "Local storage full"                                                                                                                                                                                                         | Save state                                                                                                                                                                                                                                            | product p10                     |
| "Pending sync · n changes"                                                                                                                                                                                                   | Save state                                                                                                                                                                                                                                            | product p10                     |
| "Syncing"                                                                                                                                                                                                                    | Save state                                                                                                                                                                                                                                            | product p10                     |
| "Synced"                                                                                                                                                                                                                     | Save state                                                                                                                                                                                                                                            | product p10                     |
| "A version was restored"                                                                                                                                                                                                     | Banner                                                                                                                                                                                                                                                | product p10                     |
| "Your access changed"                                                                                                                                                                                                        | Banner                                                                                                                                                                                                                                                | product p10                     |
| "This tab only"                                                                                                                                                                                                              | Save state                                                                                                                                                                                                                                            | product p22                     |
| "Ready offline"                                                                                                                                                                                                              | Start screen status and Board actions offline entry                                                                                                                                                                                                   | product p22                     |
| "Updated in another tab", "Reload"                                                                                                                                                                                           | Worker replacement notice and reload action [draft]                                                                                                                                                                                                   | D-03 / R7-B                     |
| "{label} was not changed to {value}. {problem}"                                                                                                                                                                              | Refused scalar property edit [draft]                                                                                                                                                                                                                  | R8-B                            |
| "Saving before reload…", "Finish editing your text or apply pending choices, then try again."                                                                                                                                | Save progress and unfinished input [draft]                                                                                                                                                                                                            | D-03 / R7-B                     |
| "Could not confirm your changes were saved. Keep this tab open. Copy or export work before closing.", "Still waiting for a save or image upload. Keep this tab open and try again."                                          | Storage failure and reload timeout [draft]                                                                                                                                                                                                            | D-03 / R7-B                     |
| "Export your This tab only boards, then remove them from Your boards before updating."                                                                                                                                       | Temporary-board reload refusal [draft]                                                                                                                                                                                                                | D-03 / R7-B                     |
| "Could not stage photo", "Retry photo", "Dismiss photo", "The photo could not be attached. Retry or dismiss the photo."                                                                                                      | Staged photo recovery [draft]                                                                                                                                                                                                                         | D-03 / R7-C                     |
| "{filename} · Waiting for image insertion", "Waiting for the board to confirm insertion of {filename}. Keep this tab open and try again."                                                                                    | Image insertion awaiting confirmation [draft]                                                                                                                                                                                                         | D-03 / R7-C                     |
| "Could not add image to the board.", "Retry insertion", "Dismiss insertion", "The image could not be added. Retry or dismiss the insertion."                                                                                 | Refused image insertion recovery [draft]                                                                                                                                                                                                              | D-03 / R7-B                     |
| "An image upload failed. Keep this tab open and retry the upload.", "Image upload incomplete. Keep this tab open and retry the upload.", "Image insertion is incomplete. Keep this tab open and finish inserting the image." | Pending attachment recovery [draft]                                                                                                                                                                                                                   | D-03 / R7-B                     |
| "Preparing offline use…", "Update available"                                                                                                                                                                                 | Start screen status and Board actions offline entry [draft]                                                                                                                                                                                           | D-03 / R5-H                     |
| "Update"                                                                                                                                                                                                                     | Start screen action to activate the waiting update and reload                                                                                                                                                                                         | D-03, R5-H                      |
| "Add object", "Choose example"                                                                                                                                                                                               | Empty board                                                                                                                                                                                                                                           | product p4                      |
| "Create copy"                                                                                                                                                                                                                | Second tab, read-only                                                                                                                                                                                                                                 | product p22                     |
| "Select multiple"                                                                                                                                                                                                            | Phone sheet                                                                                                                                                                                                                                           | product p8                      |
| "Move to"                                                                                                                                                                                                                    | Kanban phone action                                                                                                                                                                                                                                   | product p16                     |
| "Done"                                                                                                                                                                                                                       | Phone text editing                                                                                                                                                                                                                                    | product p8                      |
| "Click or drag to place"                                                                                                                                                                                                     | Desktop insert tool hint                                                                                                                                                                                                                              | R11                             |
| "Text"                                                                                                                                                                                                                       | Text tool and its canvas placement preview                                                                                                                                                                                                            | R11                             |
| "Pen style", "Pen style options"                                                                                                                                                                                             | Current style control and its desktop or phone options                                                                                                                                                                                                | [R6][style]                     |
| "Could not open this board."                                                                                                                                                                                                 | Board open failed                                                                                                                                                                                                                                     | [TASK-160][open], [index][save] |
| "Could not save this file."                                                                                                                                                                                                  | File save failed                                                                                                                                                                                                                                      | [TASK-160][save]                |
| "Add [object] to the left/right", "Add [object] above/below"                                                                                                                                                                 | Create an adjacent sticky or shape                                                                                                                                                                                                                    | X-11                            |
| "Next sticky while editing", "Ctrl/Cmd+Enter"                                                                                                                                                                                | Commit and open the next sticky                                                                                                                                                                                                                       | X-12                            |
| "Spacing", "Adjust gap [n]", "Reorder object [n]"                                                                                                                                                                            | Desktop tidy controls for siblings in one row or column                                                                                                                                                                                               | X-13                            |
| "Alignment guides"                                                                                                                                                                                                           | Personal alignment snapping                                                                                                                                                                                                                           | X-01                            |
| "Selection properties", "Mixed", "N objects"                                                                                                                                                                                 | Shared inspector fields for multiple objects                                                                                                                                                                                                          | R9                              |
| "Title", "Label", "Colour", "Fill", "Stroke", "Lock", "Locked", "Unlocked"                                                                                                                                                   | Shared selection field labels and lock values                                                                                                                                                                                                         | R9                              |
| "0 / Ctrl/Cmd+0"                                                                                                                                                                                                             | Keyboard shortcuts, Zoom to 100%                                                                                                                                                                                                                      | R16                             |
| "Keep placing"                                                                                                                                                                                                               | Sticky placement hint                                                                                                                                                                                                                                 | proposed                        |
| "One sticky per line"                                                                                                                                                                                                        | Paste option                                                                                                                                                                                                                                          | product p5                      |
| "Save editable file"                                                                                                                                                                                                         | Export                                                                                                                                                                                                                                                | product p6                      |
| "W × H px, about N MB in memory"                                                                                                                                                                                             | Export PNG size estimate                                                                                                                                                                                                                              | proposed                        |
| "Large PNGs may fail on iPhone and iPad. Choose a lower scale or export a section."                                                                                                                                          | Export PNG warning                                                                                                                                                                                                                                    | proposed                        |
| "PNG would be W × H px. The limit is 16,384 px per side. Choose a lower scale or export a section."                                                                                                                          | Export PNG side limit                                                                                                                                                                                                                                 | proposed                        |
| "PNG would be W × H px (N px). The limit is 268,435,456 px. Choose a lower scale or export a section."                                                                                                                       | Export PNG area limit                                                                                                                                                                                                                                 | proposed                        |
| "Too many unsent changes. Save an editable file to keep them."                                                                                                                                                               | Queue overflow                                                                                                                                                                                                                                        | arch p25                        |
| "Deleted"                                                                                                                                                                                                                    | Object removed while editing                                                                                                                                                                                                                          | arch p16                        |
| "Unassigned"                                                                                                                                                                                                                 | Rack equipment returned after a conflict                                                                                                                                                                                                              | product p20                     |
| "Ian just updated this card."                                                                                                                                                                                                | Attribution line                                                                                                                                                                                                                                      | arch p16                        |

The save chip uses “Pending sync · 1 change” at n = 1 (owner, 2026-12-01).
Every other count uses “changes”.

### Undrawn working copy (R-15)

Working copy for states the design does not draw. The owner may still change these strings.

- "Only your last 100 changes can be undone." — undo history expired
- "Undo starts fresh after a version is restored." — undo history cleared by a named restore
- "This edit was not queued." — an edit refused because the offline queue is full
- "Could not prepare a preview of the image." — the browser could not make the upload preview

The attribution line differs between sources: arch p16 has "Ian just updated this card." and the
p8 mockup has "Ian just moved this card". Use the pattern "{name} just {verb} this {object}" with
the verb taken from the command's history description (P-03).

Rules for new copy (proposed):

- Sentence case. No exclamation marks.
- A message that blocks the user has three parts: what happened, what is safe, what to do next.
- Name the object and the person. "Yuki deleted TR-46", not "This item was removed".
- Never show a raw error code alone. Show it after the sentence, for support.

[pen]: ../../packages/react/src/pen-panel.tsx
[inks]: ../../packages/react/src/pen-options.ts
[style]: ../../packages/react/src/phone-toolbar.tsx
[open]: ../../apps/demo/src/start-page.tsx
[palette]: ../../packages/react/src/board-chrome.tsx
[save]: ../../apps/demo/src/index.tsx

## Canvas selection controls

[draft] Desktop tidy controls appear when at least two selected siblings form a single row or column. Their bounds must share a perpendicular band of positive width. Along the row or column, adjacent bounds may touch but cannot overlap.

Quick-add places one button on each side of the selection, three quarters along the edge to leave the centre port clear. At small sizes a button moves farther outward until its entire target clears the resize and rotation hit rings. The desktop toolbar leaves room for these buttons above and below the selection. All four directions remain keyboard reachable.

## Not covered

- Dark theme.
- Illustrations, logo and marketing surfaces.
- Per-plugin visual detail beyond what the mockups on p14 to p21 show.

### Spatial keyboard selection [draft]

Ctrl/Cmd with an arrow chooses a sibling within 45 degrees of that direction. Rank by forward distance plus twice the perpendicular distance, then by object ID. With no selection, use distance to the viewport centre. Ctrl/Cmd+Shift+Down enters a group or frame at its first child in reading order. Ctrl/Cmd+Shift+Up returns to its parent.

### Object links [draft]

At every zoom, a 16 px link glyph sits outside the top-right corner of the object’s screen bounds. Its target is 24 px on desktop and 44 px on phone. Open link is also available in the selection actions.

A copied or duplicated node link follows a target copied with it. An external target stays linked on the same board. A paste onto another board drops an external target. SVG preserves URL links only. PNG omits link controls and destinations.
