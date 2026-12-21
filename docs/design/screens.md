# Screens and states

Working draft, 2026-11-28. Revision R-15 in `docs/specs/revisions.md`. Status: proposed, awaiting a
design owner.

The mockups draw one state: an object selected on a synced shared board. Product p25 asks for
eleven. This file specifies the rest. Sections are keyed by the feature IDs in
`.claude/feature-map.yaml`.

- Behaviour marked with a page number is from the spec.
- Layout, and any string not listed in the Copy table of `design-system.md`, is proposed. Proposed
  strings are in _italics_.

## Figma

[Blanco screens](https://www.figma.com/design/ANZDjg7sGnoExi3Juw4u3n) redraws the shipped static
demo as editable screens, captured from `main` at b32eb0f on 2026-12-20. It has one page each for
Start, Board (desktop and phone), Dialogs and panels, Collaboration, Plugins and the eleven
states below. Frames are named `<feature-id> / <state> / <desktop|phone>`.

- The shared-board screens on the Collaboration page are drawn from this file, because the static
  demo has no server. They are labelled "From spec — not in the shipped static site".
- Names, comments and other content are example data.
- The file is a snapshot, not a source of truth. Where it differs from this file, this file
  governs.

## State coverage

Every state from product p25 and where it is specified.

| State             | Specified in                                         |
| ----------------- | ---------------------------------------------------- |
| Default           | Mockups p7, p14 to p21                               |
| Empty             | `start`, `board.canvas`                              |
| Selected          | Mockups. State table in `design-system.md`.          |
| Multi-selected    | `board.canvas`                                       |
| Loading           | `start`, `board.canvas`                              |
| Saving            | `board.header`                                       |
| Error             | `board.header`, `board.import`, `collab.sync-status` |
| Read-only         | `board.header`, `board.toolbar`                      |
| Missing plugin    | `board.canvas`                                       |
| Offline           | `collab.sync-status`, `start`                        |
| Permission change | `collab.sync-status`                                 |

## start

Start screen (product p4, D-01, D-04).

```
┌──────────────────────────────────────────────────────────────┐
│ [b] Blanco                                   ● Ready offline │
├──────────────────────────────────────────────────────────────┤
│  [ + Blank board ]   [ Import file ]                         │
│                                                              │
│  Examples                                                    │
│  ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐                         │
│  │ Org  │ │ Vote │ │Kanban│ │ Arch │    eight cards,         │
│  └──────┘ └──────┘ └──────┘ └──────┘    2 columns on phone   │
│  ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐                         │
│  │ Flow │ │ Seq  │ │ Rack │ │ Fab  │                         │
│  └──────┘ └──────┘ └──────┘ └──────┘                         │
│                                                              │
│  Recent                                                      │
│  City Guide Launch      Local    2 min ago          ⋯        │
│  Rainy City Walk        Shared   yesterday          ⋯        │
└──────────────────────────────────────────────────────────────┘
```

| State                 | Behaviour                                                                                                                                                |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First visit           | No account, no service call. Examples, fonts and assets come from the static site (D-01).                                                                |
| Offline cache filling | _"Preparing offline use…"_ with progress. "Ready offline" only when the whole manifest, required plugins and fonts are cached (arch p12).                |
| No recent files       | The Recent section is replaced by one line: _"Boards you create are saved in this browser."_                                                             |
| Recent file missing   | The entry stays in the list, marked _"Not in this browser"_, and offers "Import file" (product p4).                                                      |
| Recent entry          | Shows name, "Local" or "Shared" origin (product p4), last edited.                                                                                        |
| Example opened        | Creates a private copy. The source example is never modified (D-04).                                                                                     |
| Clear local copy      | Dialog shows the board name, what will be lost, any unsynchronized content, and an export action before the delete action (D-04, arch p22).              |
| Storage refused       | Banner: "This tab only". _"This browser is not keeping boards. Save an editable file before closing."_ with a "Save editable file" action (product p22). |

## board.header

**Proposed working layout under R-28 (guide pp1, 7–9).** The desktop board pill floats at top
left with Board outline, the board title, role where applicable and one save-state chip. People
and Share float at top right. At 600–1023 px the avatar stack becomes a People button and one
panel opens at a time. Below 600 px the header keeps Board outline, title and Share where
available. Keep mode, save state and member information accessible in the compact board
identity and its outline surface. A read-only member retains Board outline and Fit (spec,
product pp7, 10 and Q-03. Proposed entry points, guide pp8–9).

| Action                                                   | Proposed location                                                                                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Browse named sections, objects and readable content      | Board outline. A section row can jump the camera (guide pp1, 7, 9. Q-03 preserves the object list and content views).                 |
| Search                                                   | Board outline, with the existing Search name and result behaviour.                                                                    |
| Comment and open threads                                 | Comment in the creation dock where supported. Existing threads remain reachable from numbered pins and the outline (guide pp7–9, 15). |
| Versions, Activity and Board links                       | Board actions menu from the board pill.                                                                                               |
| Export PNG or SVG, Save editable file and Import .blanco | Board actions menu where supported.                                                                                                   |
| Share and role                                           | Share at top right. Retain role visibility and capability gates (guide pp1, 7–8, spec product p10).                                   |

Board actions retain their capability, role and export gates. The desktop action locations are
working defaults. Phone keeps the same actions reachable through its layout. “Your access
changed” appears once as a canvas banner (spec, product p10).

| State                    | Save-state chip                                         | Other changes                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Local, saved             | “Saved locally”                                         | “Local document” by the title. The board actions menu holds export and Save editable file.                                                                         |
| Local, write in progress | _"Saving…"_                                             |                                                                                                                                                                    |
| Local, quota exceeded    | "Local storage full" with danger colour and icon        | Banner with "Save editable file". Content stays in memory (product p10).                                                                                           |
| Local, no persistence    | "This tab only" with warning colour and icon            | Same banner as the start screen                                                                                                                                    |
| Local, second tab        | _"Open in another tab"_                                 | Board is read-only. "Create copy" action. _"Take over editing"_ becomes available when the first tab releases its lease or the lease is found stale (product p22). |
| Shared, synced           | "Synced" with success dot (measured, p7)                |                                                                                                                                                                    |
| Shared, pending          | “Pending sync · 1 change” or “Pending sync · n changes” | Pending count appears once (spec, product p10).                                                                                                                    |
| Shared, sending          | “Syncing”                                               | Sending with no pending board transactions.                                                                                                                        |
| Shared, offline          | “Offline · Pending sync · n changes”                    | Use singular “change” at one. See `collab.sync-status` (spec, product p10).                                                                                        |
| Viewer role              | _"View only"_ chip beside the title                     | Editing tools exit (product p7)                                                                                                                                    |
| Commenter role           | _"Comment only"_ chip beside the title                  | Editing tools exit. Comment stays.                                                                                                                                 |

- Renaming the board happens in place. Enter commits, Esc cancels.
- Document tools stay reachable while an object is selected, and using them does not steal text
  focus (product p4).

## board.canvas

| State                     | Behaviour                                                                                                                                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Empty board               | Centred: "Add object" and "Choose example" (product p4). The dotted grid is visible.                                                                                                                                  |
| Loading                   | Placeholders at each object's bounds while components load (product p4). The board is pannable.                                                                                                                       |
| Attachment failed         | The image shows a placeholder with a retry action. Everything else stays editable (product p4).                                                                                                                       |
| Multi-selected            | One bounding outline around the set plus a thin outline per object. Inspector shows shared properties and an Arrange group: align, distribute, group, lock, order (E-02).                                             |
| Group entered             | Objects outside the group dim to 40%. Breadcrumb at the top-left shows the path. Esc goes up one level (E-02).                                                                                                        |
| Dragging                  | Preview follows the pointer. Nothing is committed until release. Esc restores (E-02).                                                                                                                                 |
| Locked object             | Selectable, inspectable, not movable. Inspector offers Unlock (E-02).                                                                                                                                                 |
| Missing plugin            | Hatched box at the object's bounds with the plugin name and version. Inspector: _"This object needs the {plugin} plugin. Its data is kept unchanged."_ Not editable. Movable only if the host allows (P-05, arch p5). |
| Missing rules, UI present | Object renders. Create and edit actions are disabled with the reason (arch p10).                                                                                                                                      |
| Linked object deleted     | Board opens. Banner: _"That object was deleted."_ with a dismiss action (product p4).                                                                                                                                 |
| Oversized paste           | Dialog previews the object count and that undo covers the whole paste (product p5, arch p9).                                                                                                                          |

### Grid and view

**Proposed (guide pp4, 7–8).** View exposes Dots (default), Lines and None plus a separate
Snap to grid switch (off by default). Changes affect the current person’s view. Present and
PNG/SVG omit the grid by default. Include grid is an explicit export option. Exit Present to
restore the editing view. See the [grid rules](design-system.md#canvas-grid) for coordinates
and scaling. Keep Fit board and Fit selection available in the zoom menu and keep Fit visible
while panning.

## board.toolbar

- **Desktop (proposed, guide pp1, 7):** creation dock at bottom centre in Select, Sticky, Text,
  Shape, Pen, Connector, Comment, More order. Hand lives in More. Undo and Redo float at
  bottom left, and −, %, + and Fit float at bottom right.
- **Phone (proposed, guide pp8–9):** Select, Sticky, Comment, More, Undo and Redo occupy fixed
  dock positions (Comment appears on signed-in shared boards; Undo and Redo show icons only below
  360 CSS px). Fit sits above the dock. More opens one labelled “More tools” sheet with tools and
  View settings. Pen closes the sheet and exposes Done. Keep dock actions and sheets inside safe
  areas and preserve the draft when the keyboard or orientation changes.
- **Selection (proposed, guide pp1, 5, 13):** anchor Fill, Type, Align and More to the selection.
  Flip below an object at the top edge. More offers Duplicate, Move to frame and Connect to…
  where eligible. Show mixed style values and keep the inspector available for card and
  plugin fields (spec, product p7).
- Read-only keeps Select, Hand and navigation. Comment remains for commenters (spec, product p10).
- When write access is lost mid-gesture, cancel the gesture, return to Select and show “Your
  access changed” (spec, product pp7, 10).
- The host supplies equivalent commands and shortcuts when it replaces `Board.Toolbar`
  (spec, product p3).

## board.inspector

- Keep the right inspector for card and plugin fields (spec, product p7). Phone uses a bottom
  sheet with the same fields and order (proposed, guide pp7–9).
- A field being edited by someone else shows their colour and "{name} · {device}" (measured, p7).
  It stays editable: text merges (C-03).
- A command-only field (arch p10) is shown as read-only text with the command as a button beside
  it, for example "Column: In Review [Move to]".
- Validation failure: the field keeps the typed value, shows the reason below it and does not
  submit (product p13).
- A rejected change: the field returns to the authoritative value. The rejected text is offered
  for copying (arch p14).

## board.text

| State                            | Behaviour                                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Editing                          | DOM overlay matching the object's position and zoom. System selection and clipboard (E-05).                                                 |
| IME composing                    | Underlined composition text. Enter and Esc go to the input method. Nothing is sent (E-05).                                                  |
| Remote change to the same object | The overlay is not remounted. Caret and candidate window stay (arch p7, p16).                                                               |
| Object deleted while editing     | Overlay becomes read-only. "Deleted". _"{name} deleted this object. Copy your text to keep it."_ with a Copy action (product p8, arch p16). |
| Keyboard hidden on phone         | Draft is kept. Returning to the field restores it (product p8).                                                                             |

## board.connect

- Click or tap source then target. Dragging from a desktop port is a shortcut. A pending
  phone connector exposes “Choose destination” and Cancel (proposed, guide p10. Phone
  tap-to-link and no-drag alternatives are spec, product p8, Q-06).
- While connecting, valid targets show their ports enlarged and invalid ones dim.
- Where ports overlap on a phone, tapping the object opens a port list (Q-02).
- Deleting a part that has edges: dialog lists the affected edges and what happens to each
  (product p6).

## board.sections

- Board outline opens the section and object tree, with objects inside their sections (spec,
  Q-03. Proposed entry point, guide pp1, 7, 9).
- Each row announces name, type, a position summary and available actions (Q-03).
- Present mode steps through sections in list order. Phone has a Next button (arch p9).

## board.search

- Opens from Board outline (proposed, R-28). Searches text, names, sections and object IDs
  (spec, product p4).
- Choosing a result moves the camera to the object and names its section. Back returns to the
  previous view (product p4).
- No results: _"Nothing on this board matches."_

## board.export

```
┌ Export ───────────────────────────────┐
│ What     (•) Selection ( ) Section    │
│          ( ) Whole board              │
│ Format   (•) PNG  ( ) SVG             │
│          ( ) Editable file (.blanco)  │
│ Options  [ ] Transparent background   │
│          [ ] Include discussions      │
│ Scale    [ 2x ▾ ]                     │
│                                       │
│ ⚠ 2 objects have no vector exporter   │
│   and will be embedded as images.     │
│   [Show objects]                      │
│                                       │
│              [Copy]  [Download]       │
└───────────────────────────────────────┘
```

| State                   | Behaviour                                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Default                 | Selection bounds, handles, cursors and comment pins are excluded (product p6).                                    |
| Missing vector exporter | List the affected objects first. Offer bitmap substitution, placeholders or cancel (product p6, arch p6).         |
| Asset unavailable       | List them. Offer wait, retry, or export with placeholders (product p6).                                           |
| Too large               | Offer a lower scale or section export (product p6).                                                               |
| Clipboard unavailable   | Copy is replaced by Download with a one-line reason (product p6).                                                 |
| Denied by policy        | The action is hidden or disabled with _"Export is turned off for this board."_ (R-09).                            |
| Include discussions     | Shown only for "Editable file" and only to a user authorized to back up discussions. Off by default (product p6). |

## board.import

| State               | Behaviour                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------- |
| Valid file          | Creates a new local board. The original file and any open board are untouched (arch p6). |
| Validation failure  | Returns to the previous board. Names the first problem in plain words (product p6).      |
| Over a limit        | States the limit and the file's value. Limits are shown before import (arch p6).         |
| Newer format        | Read-only preview plus a way to keep the original file (product p6).                     |
| Unknown plugin data | Imports. Affected objects appear in the missing-plugin state (P-05).                     |

## board.share

| Board                    | Panel contents                                                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local, no service        | "Save editable file" and image export (product p3).                                                                                                                               |
| Local, service available | The above plus "Create shared copy". Progress per attachment. The link appears only after the server confirms. On failure the original is kept and Retry is offered (product p3). |
| Shared, owner            | Members with roles. Create a link with role and expiry. Revoke links. Remove members (product p10).                                                                               |
| Shared, not owner        | Member list, read-only. Own role stated.                                                                                                                                          |

Opening a shared link:

| Result                  | Screen                                                                      |
| ----------------------- | --------------------------------------------------------------------------- |
| Authorized              | Board loads with the role's actions only.                                   |
| Link invalid or expired | _"This link no longer works."_ with a route back to documents (product p3). |
| Room deleted            | _"This board was deleted."_ with a route back (product p3).                 |
| Access revoked          | "Your access changed" with a route back (product p3).                       |

## collab.presence

- People and Share sit top right on desktop (proposed, guide pp1, 7, 16). Tablet uses one
  People button. The participant list shows full names and editing status and offers Follow
  and a personal cursor visibility toggle (guide p16. Explicit Follow is spec, product p4).
- Following: a border in the member's colour around the canvas and a _"Following {name}"_ chip with
  a Stop action. Any manual camera input also stops it (product p4, arch p7).
- Remote cursors are throttled and disappear when presence expires (spec, C-07). Proposed
  guide p16 defaults fade the idle label after 3 seconds and the pointer after 10. Movement
  restores both. On touch, a deliberate action can pulse a name. Keep People keyboard and
  screen-reader accessible and avoid announcements on pointer movement (spec, Q-03, Q-04).

## collab.sync-status

| Event                        | What the user sees                                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection lost              | _"Offline"_ plus "Pending sync · n changes". Editing continues (C-06).                                                                                      |
| Reconnecting                 | “Pending sync · n changes” until no transactions are pending, then “Syncing” if still sending.                                                              |
| All confirmed                | "Synced" (product p10).                                                                                                                                     |
| Asset upload failed          | The asset shows its own retry. Other changes still sync (product p23).                                                                                      |
| Transaction rejected         | Banner names what was rejected and why. The draft is offered for copying (arch p14).                                                                        |
| Role downgraded              | "Your access changed". Edits stop. Unsent work is listed with an export action if policy allows (product p10).                                              |
| Access revoked               | Session closes. Route back to documents (arch p13).                                                                                                         |
| Version restored by an owner | "A version was restored". Pending work from the old baseline is listed, with preview, save as draft, or reapply after confirmation (product p10, arch p19). |
| Queue overflow               | _"Too many unsent changes. Save an editable file to keep them."_ with the action (arch p25 T-07).                                                           |

## collab.comments

- A pin on the canvas, anchored to a point, an object or a part. Pins follow their object
  (spec, product p10). Show stable pin numbers, a Resolved filter and personal unread state
  with a dot and the word “Unread” (proposed, guide pp7, 15).
- Thread panel: comments, reply box, Resolve or Reopen according to role (product p10).
- Target deleted: the thread stays in the list, marked _"Object deleted"_, at its last position
  (product p10, arch p19).
- Commenters can edit or delete their own comments (product p10). Each of the author's own
  comments has an overflow menu with Edit and Delete.
- On phone, Comment sits in the dock. Tap the canvas or an object to place the pin. Open one
  thread in a bottom sheet with Reply and Send above the keyboard. Resolve and Reopen sit in
  the sheet header. Return focus to the originating pin or outline row (proposed, guide pp8–9, 15. Follow the focus and role requirements in Q-04 and product pp4, 10).
- Pins are not exported (product p6).

## collab.versions

- List of named versions with author and time. Create a named version (editor and owner).
- Restore is owner-only and has two steps: preview of changed objects and assets, then confirm
  (product p10).
- If the board changed since the preview, restore is refused and a fresh preview is required
  (arch p19).

## collab.activity

- Entries: who, what, when, with a link to the object (product p7).
- The latest author is shown with an object's status in the inspector (product p7). The p7 mockup
  draws it as its own ACTIVITY row below EDITING NOW.
- Only users allowed to see activity get the panel (arch p22).

## Personal undo feedback

Not a screen, but undrawn and required (C-04).

| Outcome                        | Message                                                               |
| ------------------------------ | --------------------------------------------------------------------- |
| Undone in full                 | None. The change is visible.                                          |
| Partly skipped                 | _"Undid your move. {name} changed {field} since, so that was kept."_  |
| Nothing to undo                | _"{name} changed this since. Nothing was undone."_                    |
| History expired or new version | _"That change is from before a restore and can no longer be undone."_ |

## Plugin screens

The mockups on p14 to p21 are the reference for each plugin's desktop view. Phone views are
described in words only (`docs/specs/domains.md`) and are not drawn. Each plugin needs, at minimum:

- A bottom sheet with the same fields as its desktop inspector.
- A list-based alternative for its main drag: manager search (U-01), tap to vote with points
  remaining and Submit in the sheet (U-02), Move to (U-03), source and
  target taps (U-04, U-05), event list (U-06), slot list (U-07), coordinate fields (U-08).
- A rule-violation state that names the rule and offers the fix.
