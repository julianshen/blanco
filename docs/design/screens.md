# Screens and states

Working draft, 2026-11-28. Revision R-15 in `docs/specs/revisions.md`. Status: proposed, awaiting a
design owner.

The mockups draw one state: an object selected on a synced shared board. Product p25 asks for
eleven. This file specifies the rest. Sections are keyed by the feature IDs in
`.claude/feature-map.yaml`.

- Behaviour marked with a page number is from the spec.
- Layout, and any string not listed in the Copy table of `design-system.md`, is proposed. Proposed
  strings are in _italics_.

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

**Proposed working layout (R-27 A, owner approved 2026-12-02).** On desktop, the logo,
product name, in-place board title and role chip share one row with the save-state chip,
avatar stack, Search and Comments icon buttons, More (⋯), and filled Share button.

| Desktop action     | Location                  |
| ------------------ | ------------------------- |
| Search             | Header icon button        |
| Comments           | Header icon button        |
| Versions           | More → Versions           |
| Activity           | More → Activity           |
| Sections           | More → Sections           |
| Board links        | More → Board links        |
| PNG or SVG export  | More → Export PNG or SVG  |
| Save editable file | More → Save editable file |
| Share              | Filled button after More  |

More respects the board’s capabilities, role and export policy. Search and Comments retain
their accessible names. Save state appears once in the header. “Your access changed” is a
one-time canvas banner.

| State                    | Save-state chip                                  | Other changes                                                                                                                                                      |
| ------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Local, saved             | "Saved locally"                                  | "Local document" by the title. More holds export and Save editable file.                                                                                           |
| Local, write in progress | _"Saving…"_                                      |                                                                                                                                                                    |
| Local, quota exceeded    | "Local storage full" with danger colour and icon | Banner with "Save editable file". Content stays in memory (product p10).                                                                                           |
| Local, no persistence    | "This tab only" with warning colour and icon     | Same banner as the start screen                                                                                                                                    |
| Local, second tab        | _"Open in another tab"_                          | Board is read-only. "Create copy" action. _"Take over editing"_ becomes available when the first tab releases its lease or the lease is found stale (product p22). |
| Shared, synced           | "Synced" with success dot (measured, p7)         |                                                                                                                                                                    |
| Shared, pending          | "Syncing"                                        | Tap or click opens the pending list with the count.                                                                                                                |
| Shared, sending          | "Syncing"                                        | The count is available in the pending list.                                                                                                                        |
| Shared, offline          | _"Offline"_                                      | The pending list gives the count. See `collab.sync-status`.                                                                                                        |
| Viewer role              | _"View only"_ chip beside the title              | Editing tools exit (product p7)                                                                                                                                    |
| Commenter role           | _"Comment only"_ chip beside the title           | Editing tools exit. Comment stays.                                                                                                                                 |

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

## board.toolbar

- Layout is in `design-system.md` (R-16).
- Read-only: only Select and Pan remain. Comment remains for commenters.
- Write access lost mid-gesture: the gesture is cancelled, the tool returns to Select, and "Your
  access changed" is shown (product p7, p10).
- Host toolbar: when the host removes `Board.Toolbar`, shortcuts and the phone tool bar are the
  host's responsibility, through the same commands (product p3).

## board.inspector

- Desktop: right column. Phone: bottom sheet. Same fields, same order.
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

- Desktop: drag from a port. Phone: tap source, then tap target (product p8).
- While connecting, valid targets show their ports enlarged and invalid ones dim.
- Where ports overlap on a phone, tapping the object opens a port list (Q-02).
- Deleting a part that has edges: dialog lists the affected edges and what happens to each
  (product p6).

## board.sections

- Section list and object list share one panel: sections as groups, objects inside them (Q-03).
- Each row announces name, type, a position summary and available actions (Q-03).
- Present mode steps through sections in list order. Phone has a Next button (arch p9).

## board.search

- Opens from the header. Searches text, names, sections and object IDs (product p4).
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

- Avatars in the header. Selecting one offers Follow (product p4).
- Following: a border in the member's colour around the canvas and a _"Following {name}"_ chip with
  a Stop action. Any manual camera input also stops it (product p4, arch p7).
- Remote cursors are throttled and disappear when presence expires (C-07).

## collab.sync-status

| Event                        | What the user sees                                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection lost              | _"Offline"_ plus "Pending sync · n changes". Editing continues (C-06).                                                                                      |
| Reconnecting                 | "Syncing". Count falls as transactions settle.                                                                                                              |
| All confirmed                | "Synced" (product p10).                                                                                                                                     |
| Asset upload failed          | The asset shows its own retry. Other changes still sync (product p23).                                                                                      |
| Transaction rejected         | Banner names what was rejected and why. The draft is offered for copying (arch p14).                                                                        |
| Role downgraded              | "Your access changed". Edits stop. Unsent work is listed with an export action if policy allows (product p10).                                              |
| Access revoked               | Session closes. Route back to documents (arch p13).                                                                                                         |
| Version restored by an owner | "A version was restored". Pending work from the old baseline is listed, with preview, save as draft, or reapply after confirmation (product p10, arch p19). |
| Queue overflow               | _"Too many unsent changes. Save an editable file to keep them."_ with the action (arch p25 T-07).                                                           |

## collab.comments

- A pin on the canvas, anchored to a point, an object or a part. Pins follow their object
  (product p10).
- Thread panel: comments, reply box, Resolve or Reopen according to role (product p10).
- Target deleted: the thread stays in the list, marked _"Object deleted"_, at its last position
  (product p10, arch p19).
- Commenters can edit or delete their own comments (product p10). Each of the author's own
  comments has an overflow menu with Edit and Delete.
- Phone: the Comment entry is under More. Tap the canvas or an object to place the pin. The thread
  opens in the bottom sheet with the reply box above the keyboard. Resolve and Reopen are buttons in
  the sheet header (product p4, journey 2).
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
