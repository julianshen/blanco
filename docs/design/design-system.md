# Design system

Working draft, 2026-11-28. Revision R-14 and R-16 in `docs/specs/revisions.md`. Status: proposed,
awaiting a design owner.

The product spec shows the design through ten mockups (product p7, p8, p14 to p21, rendered in this
directory) and one sentence of visual direction (Q-01). This file turns that into rules an
implementer can follow. Each rule is marked:

- **spec**: stated in the source, with its page.
- **measured**: read off the mockups.
- **proposed**: new. Nothing in the source decides it.

Machine-readable values are in [`tokens.json`](tokens.json). `tools/design/contrast.test.js` checks
them on every `npm test`.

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

All colours are semantic tokens. Components never use a raw hex value. Hosts may override any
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

| Token                                           | Value                | Why it is needed                                                           |
| ----------------------------------------------- | -------------------- | -------------------------------------------------------------------------- |
| `text.warning`                                  | `#8a5a14`            | The measured amber is 3.3:1 on white. It works as an outline, not as text. |
| `text.danger`, `status.danger`                  | `#b3261e`            | The mockups show no error. Rejections and storage failures need one.       |
| `surface.warningSubtle`, `surface.dangerSubtle` | `#fbf0dc`, `#fbeae9` | Banner backgrounds                                                         |
| `action.primaryHover`                           | `#5843b3`            | Hover and pressed state                                                    |
| `presence.3` to `presence.6`                    | see tokens           | The mockups show two collaborators. C-07 needs more.                       |

Rules:

- `#78778c` (`border.strong`) is 4.4:1 on white. Use it for lines and icons, never for text.
- `border.default` is 1.4:1 on white. A card edge may use it. A control whose boundary is the only
  thing identifying it (an empty input, an unchecked box) uses `border.strong`.
- Presence colours are assigned in join order and always shown with the member's name or initial
  (spec, product p7 "pair colors with labels, icons or shapes"). After six members the colours
  repeat and the names disambiguate.
- The first presence colour is measured as the same purple as `action.primary` (Ian, p7). A remote
  member's selection can therefore match the local selection colour. Presence never relies on
  colour: the remote outline is thinner, has no handles and always carries a name tag. Whether
  the presence palette should avoid the action colour is a design owner's call.
- The measured amber `status.warning` is 3.1:1 on the canvas and below 3:1 on `surface.sunken`
  (2.8) and on a yellow sticky (2.9). Use it for icons and fills on `surface.panel`. Outlines
  drawn over board content use the proposed darker `outline.warning`. On p21 the dash pattern, not
  the colour, is what identifies the clearance envelope.
- `text.secondary` is below 4.5:1 on the three `accent.*` colours (3.8 to 4.2). Text on an accent
  uses `text.primary`.
- No dark theme in v1. Tokens are semantic so one can be added without touching components.

## State language

Q-01 requires selection, focus, read-only, lock and warning to differ by shape or label. The
mockups draw selection only. The rest is proposed.

| State                          | Visual                                                                                              | Non-colour cue                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Selected by me                 | 2 px solid `action.primary` outline (measured, p7)                                                  | Resize handles, inspector opens                               |
| Selected by someone else       | 1 px solid outline in their presence colour, no handles                                             | Name tag at the top-left corner, always visible               |
| Keyboard focus                 | 2 px `focus.ring` offset 2 px outside the element                                                   | Offset gap distinguishes it from selection                    |
| Hover (desktop only)           | 1 px `border.strong` outline                                                                        | Cursor change. Never the only cue (A-08).                     |
| Locked                         | Lock icon at the top-right corner whether or not it is selected. When selected, handles are dimmed. | Lock icon                                                     |
| Read-only board (viewer)       | Tool rail collapses to Select and Pan                                                               | "View only" chip in the header                                |
| Comment-only board (commenter) | Tool rail keeps Select, Pan and Comment                                                             | "Comment only" chip in the header                             |
| Warning                        | 1.5 px dashed `outline.warning` outline                                                             | Dash pattern, warning icon and a text reason in the inspector |
| Error or rejected              | 1.5 px solid `status.danger` outline                                                                | Error icon and a text reason with an action                   |
| Missing plugin                 | Hatched fill inside the object's bounds                                                             | Plugin name and version as text (P-05)                        |
| Pending sync                   | No change to the object                                                                             | Count in the header (C-06)                                    |
| Remote edit in progress        | Field outlined in the editor's presence colour                                                      | "Yuki · phone" label (measured, p7)                           |
| Drop target                    | `surface.primarySubtle` fill                                                                        | Insertion line (measured, p16)                                |

## Typography

Sizes are proposed. The constraints are from the spec.

| Role          | Size / weight       | Used for                                    |
| ------------- | ------------------- | ------------------------------------------- |
| `label`       | 11 / 600, uppercase | Inspector field labels (measured style, p7) |
| `caption`     | 12 / 400            | Sub-labels, attribution lines               |
| `body`        | 14 / 400            | Default UI text                             |
| `bodyStrong`  | 14 / 600            | Card titles, inspector values               |
| `title`       | 16 / 600            | Panel titles, board title                   |
| `heading`     | 20 / 700            | Section names on the canvas, dialog titles  |
| `input.phone` | 16 / 400            | Every text input on a phone                 |

Constraints:

- The UI and every board font must render Traditional Chinese (spec, U-03 acceptance text).
- Fonts used on the canvas must be available to SVG and PNG export and must be part of the offline
  cache manifest before "Ready offline" is shown (spec, arch p3 ADR-02, arch p12).
- Phone inputs are at least 16 px so the browser does not zoom the page on focus (proposed).
- Layout must survive browser zoom and large system fonts with Done still reachable (spec, Q-05).
- The font family is not chosen. A system stack satisfies all four constraints. A web font has to
  be checked against each of them first.

## Layout

### Shell (measured, p7 and p14 to p21)

```
┌────────────────────────────────────────────────────────────────────────┐
│ [b] Blanco │ Board title                  ● Synced   (I)(Y)   [Share] │  header
├────┬───────────────────────────────────────────────────┬───────────────┤
│ ▷  │ Section title                                     │ Panel title   │
│ ▭  │                                                   │ ───────────── │
│ ▱  │                                                   │ LABEL         │
│ ～ │              dotted canvas                        │ Value         │
│ T  │                                                   │               │
│ ╱  │                                                   │ LABEL         │
│ ▢  │                                                   │ Value         │
└────┴───────────────────────────────────────────────────┴───────────────┘
 tool rail                                                inspector
```

- Header: logo, product name, board title, then save state, member avatars and Share on the right.
- Tool rail: floating, vertically centred on the left edge, one column.
- Inspector: fixed right column on desktop, present only while something is selected or a panel is
  open (spec, product p7 "keeping the workspace visible").

Proposed sizes: header 48 px, rail 48 px, inspector 320 px.

### Tool rail (R-16)

The mockups show seven icons. E-03 lists nine object types.

| Position        | Entry       | Shortcut       | Contains                                                       |
| --------------- | ----------- | -------------- | -------------------------------------------------------------- |
| 1               | Select      | `V` (spec)     | Pan is `H` (spec) and the hand toggle on phone                 |
| 2               | Shape       | `R` (proposed) | Rectangle, ellipse, diamond. The last one used is the default. |
| 3               | Sticky note | `N` (spec)     |                                                                |
| 4               | Draw        | `D` (proposed) | Freehand stroke                                                |
| 5               | Text        | `T` (spec)     |                                                                |
| 6               | Connector   | `C` (proposed) | Straight or elbow                                              |
| 7               | Comment     | `M` (proposed) | Hidden when the adapter lacks `comments`                       |
| below a divider | Insert      |                | Image, Section, template, library item, plugin objects         |

- Every entry shows its name and shortcut on hover and on keyboard focus (spec, product p7).
- A grouped entry opens on long press, right click or the arrow keys.
- A plugin adds its objects to Insert, not to the rail, unless the host composes its own toolbar.

### Breakpoints

The spec requires checks at 360, 390, 768 and 1440 CSS px (product p25). Which layout each width
gets is proposed.

| Width       | Layout  | Inspector                                                            | Tools                                                        |
| ----------- | ------- | -------------------------------------------------------------------- | ------------------------------------------------------------ |
| Below 600   | Phone   | Bottom sheet                                                         | Bottom bar: Select or Pan toggle, Sticky, Text, Insert, More |
| 600 to 1023 | Tablet  | Bottom sheet in portrait. Overlay panel from the right in landscape. | Left rail                                                    |
| 1024 and up | Desktop | Fixed right column                                                   | Left rail                                                    |

World coordinates never change with width (spec, arch p7).

- Touch targets are 44 × 44 CSS px whenever the pointer is coarse or the width is below 1024, so a
  touch tablet gets phone-sized targets (spec for phones, Q-02. Extension to tablets is proposed).
- The tablet overlay inspector is 320 px wide and full height, and closes on outside tap.

### Phone tool bar (proposed)

| Entry               | Behaviour                                                                                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Select / Pan toggle | Shows the active mode as icon and label (spec, product p8 "show the active tool mode"). In Select mode a one-finger drag on empty space still pans (spec). |
| Sticky              | Places a sticky at the view centre and opens its sheet                                                                                                     |
| Text                | Places text at the view centre and opens the keyboard                                                                                                      |
| Insert              | Shape, Draw, Connector, Image (photo, file or camera), Section, plugin objects                                                                             |
| More                | Undo, Redo, "Select multiple", Search, Object list, Export, Share                                                                                          |

"Select multiple" (spec, product p8): the bar is replaced by a selection bar showing the count,
with Done, Arrange, Duplicate and Delete. Each tap toggles one object. Long press on an object
enters the same mode (spec, arch p9). Done or Back leaves it and keeps the selection.

### Phone (measured, p8)

```
┌──────────────────────────┐
│ Blanco  Title  ● Synced(I)│  header, 48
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

## Components

Only what the spec needs. Each has a desktop and a phone form with the same command behind it.

| Component       | Desktop                                                                                                      | Phone                                                  | Spec basis                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------ |
| Button          | 32 px high                                                                                                   | 44 px high                                             | Q-02                                                               |
| Icon button     | 32 × 32 with tooltip                                                                                         | 44 × 44 with visible label where space allows          | Q-02, product p7                                                   |
| Save-state chip | Dot plus text in the header                                                                                  | Dot plus short text. Tap opens details.                | product p10                                                        |
| Avatar stack    | Up to four, then "+n"                                                                                        | Up to two, then "+n"                                   | C-07                                                               |
| Inspector field | Uppercase label above value                                                                                  | Same, full width                                       | measured, p7                                                       |
| Status chip     | Pill with `surface.*Subtle` fill                                                                             | Same                                                   | measured, p8                                                       |
| Banner          | Top of canvas, icon, text, one action                                                                        | Top of sheet or canvas                                 | product p25 "every blocking message offers a feasible next action" |
| Dialog          | Centred, focus trapped, Esc closes                                                                           | Full-height sheet, Back closes                         | Q-04                                                               |
| Menu            | Popover with shortcuts shown                                                                                 | Action sheet                                           | product p13 "menus show the active shortcuts"                      |
| Presence cursor | Arrow plus name tag (measured, p7)                                                                           | Not shown for the local user                           | C-07                                                               |
| Port            | 8 px dot, 24 px hit area                                                                                     | 8 px dot, 44 px hit area, port list where they overlap | Q-02                                                               |
| Nudge pad       | Arrow keys, 1 px and 10 px with Shift                                                                        | Four direction buttons plus X and Y fields             | Q-06, product p8                                                   |
| Object list     | Tree by section in a left panel                                                                              | Full-screen list                                       | Q-03                                                               |
| Content view    | Selecting a row in the object list shows the object's full text and fields as ordinary DOM, in reading order | Same, full screen                                      | Q-03 "Text, cards and equipment have readable content views"       |
| Placeholder     | Skeleton block in the object's bounds                                                                        | Same                                                   | product p4                                                         |

## Interaction rules

| Rule                                                                                                               | Basis                     |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| Esc or Back exits in order: inner editor, tool, selection, panel.                                                  | spec, product p4, arch p9 |
| Opening a panel moves focus into it. Closing returns focus to the trigger.                                         | spec, Q-04                |
| Tab order is header, tools, content, panel.                                                                        | spec, Q-04                |
| Shortcuts act on the focused board only.                                                                           | spec, D-05                |
| Inside a text editor, system text shortcuts win. During IME composition, Enter and Esc belong to the input method. | spec, E-05                |
| A drag shows a preview and commits once on release. Esc during a drag restores the start.                          | spec, E-02                |
| Announcements are sparing: state changes, not cursor frames.                                                       | spec, Q-04                |
| Under reduced-motion, follow-camera moves and sheet transitions are instant.                                       | spec, Q-06                |
| Thin lines have hit areas enlarged in screen pixels, not world units.                                              | spec, product p8          |

## Copy

Strings the spec gives literally. Use them as written. They are defaults and hosts may replace
them (product p13).

| String                                                         | Where                                    | Page        |
| -------------------------------------------------------------- | ---------------------------------------- | ----------- |
| "Local document"                                               | Header, local board                      | product p3  |
| "Create shared copy"                                           | Share panel                              | product p3  |
| "Saved locally"                                                | Save state                               | product p10 |
| "Local storage full"                                           | Save state                               | product p10 |
| "Pending sync · n changes"                                     | Save state                               | product p10 |
| "Syncing"                                                      | Save state                               | product p10 |
| "Synced"                                                       | Save state                               | product p10 |
| "A version was restored"                                       | Banner                                   | product p10 |
| "Your access changed"                                          | Banner                                   | product p10 |
| "This tab only"                                                | Save state                               | product p22 |
| "Ready offline"                                                | Start screen, header details             | product p22 |
| "Add object", "Choose example"                                 | Empty board                              | product p4  |
| "Create copy"                                                  | Second tab, read-only                    | product p22 |
| "Select multiple"                                              | Phone sheet                              | product p8  |
| "Move to"                                                      | Kanban phone action                      | product p16 |
| "Done"                                                         | Phone text editing                       | product p8  |
| "One sticky per line"                                          | Paste option                             | product p5  |
| "Save editable file"                                           | Export                                   | product p6  |
| "Too many unsent changes. Save an editable file to keep them." | Queue overflow                           | arch p25    |
| "Deleted"                                                      | Object removed while editing             | arch p16    |
| "Unassigned"                                                   | Rack equipment returned after a conflict | product p20 |
| "Ian just updated this card."                                  | Attribution line                         | arch p16    |

The pending-sync row uses the singular at n = 1: “Pending sync · 1 change” (owner,
2026-12-01); every other count keeps “changes”.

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

## Not covered

- Dark theme.
- Illustrations, logo and marketing surfaces.
- Per-plugin visual detail beyond what the mockups on p14 to p21 show.
- Icon set. The mockups use simple line icons. No set is named.
