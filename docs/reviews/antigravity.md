# Review by Antigravity: Product and design fidelity

## Summary

`docs/specs/product.md`, `docs/specs/domains.md`, and the new design specs (`design-system.md`, `screens.md`, `tokens.json`) capture the majority of the source specification accurately, and all 52 automated token contrast checks in `tools/design/contrast.test.js` pass. However, several concrete requirements from the source are omitted or left underspecified where a developer will hit ambiguity: `domains.md` and `screens.md` omit the desktop/phone interaction flow for dot voting (`U-02`), both `product.md` and `screens.md` omit commenters' ability to edit or delete their own comments, and `design-system.md` / `screens.md` leave key phone flows (`Select multiple`, Pan/Select toggle, bottom-bar entries, and large-font scrolling with the keyboard open) undefined. There are also smaller gaps in `product.md` (notably `Q-03` readable content views and `p4`/`p6`/`p8`/`p25` clauses), `board.export` (`Include discussions` option), and untested colour pairs in `tokens.json`.

## Findings

### AG-01 U-02 desktop and phone voting interactions are omitted from domains.md and screens.md
- Severity: major
- Where: `docs/specs/domains.md` > `U-02 Brainstorming and dot voting`; `docs/design/screens.md` > `Plugin screens`
- Source: "The facilitator selects eligible objects and points per member. Members tap ideas to vote or retract votes. The phone shows points remaining and offers submission from its bottom sheet." (product p15)
- Problem: Unlike the other seven domain plugins (`U-01`, `U-03`–`U-08`), `domains.md` has no `Desktop` or `Phone` bullets for `U-02`, and `screens.md` > `Plugin screens` omits `U-02` from its list of phone list-based alternatives. A developer implementing `U-02` has no specification for how a facilitator marks eligible objects and budgets on desktop, or how a phone user sees remaining points, retracts votes, and submits from the bottom sheet.
- Fix: Add `Desktop:` and `Phone:` bullets to `docs/specs/domains.md` > `U-02 Brainstorming and dot voting` ("Desktop: facilitator selects eligible objects and points per member; members tap ideas to vote or retract. Phone: bottom sheet shows points remaining and offers vote submission."), and add `vote list / points remaining in bottom sheet (U-02)` to `docs/design/screens.md` > `Plugin screens`.

### AG-02 Commenters' edit/delete rights and phone comment thread flows are missing
- Severity: major
- Where: `docs/specs/product.md` > `Roles`; `docs/design/screens.md` > `collab.comments`
- Source: "Commenters can edit or delete their own comments." (product p10); "Open a shared link on a phone, find a device, take and annotate a photo, receive a desktop reply, then resolve the thread on site." (product p4)
- Problem: Both `product.md` and `screens.md` > `collab.comments` omit that commenters can edit or delete their own comments. In addition, `screens.md` > `collab.comments` only describes a desktop-style "Thread panel" and omits how a phone user places a comment pin, reads/replies to a thread in the bottom sheet, and resolves or reopens it on site.
- Fix: Add "Commenters can edit or delete their own comments." to `docs/specs/product.md` > `Roles`, and update `docs/design/screens.md` > `collab.comments` to include own-comment edit/delete actions and the phone bottom-sheet flow for placing pins, replying, and resolving threads.

### AG-03 Phone bottom bar, Pan/Select toggle, header status, and "Select multiple" flow are unspecified
- Severity: major
- Where: `docs/design/design-system.md` > `Breakpoints`, `Phone (measured, p8)`; `docs/design/screens.md` > `board.toolbar`, `board.canvas`
- Source: "In Select mode, drag empty space to pan, tap to select, then drag the selection to move it. Two fingers control the camera. Show the active tool mode." and "Provide “Select multiple,” tap source then target to connect, and “Move to column” for tasks." (product p8)
- Problem: `design-system.md` > `Breakpoints` specifies `"Bottom bar, five entries plus More"` for phone (`< 600 px`) and mentions `"the hand toggle on phone"`, but neither `design-system.md` nor `screens.md` specifies which five entries are in the bottom bar, where the Select/Pan toggle or Undo/Redo live, or how `"Select multiple"` works on phone (entering multi-select, tapping to toggle objects, and accessing Arrange actions). Also, the `Phone (measured, p8)` header diagram omits the save-state chip, contradicting `Components > Save-state chip` ("Dot plus short text. Tap opens details.") and product p10.
- Fix: Specify the five phone bottom-bar entries (e.g., Select/Pan toggle, Shape, Sticky, Text, More), define the `"Select multiple"` toggle and multi-object action bar in `screens.md` > `board.canvas`, and include the compact save-state chip in the phone header diagram in `design-system.md`.

### AG-04 Q-03 readable content views for text, cards, and equipment are omitted
- Severity: major
- Where: `docs/specs/product.md` > `Quality` (`Q-03 Assistive technology`); `docs/design/design-system.md` > `Components` (`Object list`)
- Source: "Text, cards and equipment have readable content views." (product p25, Q-03)
- Problem: `product.md` > `Quality` (`Q-03`) omits this sentence, and neither `design-system.md` nor `screens.md` specifies how canvas text, Kanban cards, or rack/fab equipment expose readable content views to screen readers and keyboard users outside the Konva canvas.
- Fix: Add `"Text, cards and equipment have readable content views."` to `docs/specs/product.md` > `Quality` (`Q-03`), and specify in `docs/design/design-system.md` > `Components` (`Object list`) that selecting an item in the keyboard-navigable object list or inspector exposes its full readable text/fields in DOM order.

### AG-05 Commenter header state and unselected locked-object state are ambiguous
- Severity: major
- Where: `docs/design/design-system.md` > `State language`; `docs/design/screens.md` > `board.header`
- Source: "Viewers, commenters and editors see the actions their role permits." (product p3); "Selection, focus, read-only, lock and warning states each have a distinct shape or label." (product p25, Q-01)
- Problem: `design-system.md` > `State language` and `screens.md` > `board.header` only define a `"View only"` chip for read-only boards. Showing `"View only"` to a Commenter misleads them because commenters can comment, reply, and resolve/reopen their own threads (`screens.md` > `board.toolbar` keeps Comment enabled for commenters). Separately, `State language` defines `Locked` as `"Dimmed handles | Lock icon at the top-right corner"`, which leaves unselected locked objects undefined (unselected objects have no handles).
- Fix: Add a `"Comment only"` header chip for the Commenter role in `screens.md` > `board.header` and `design-system.md` > `State language`, and clarify that locked objects show the top-right lock icon when unselected and dimmed handles plus the lock icon when selected.

### AG-06 "Include discussions" backup option and auth check are missing from board.export
- Severity: major
- Where: `docs/design/screens.md` > `board.export`
- Source: "Native files normally contain canvas content. Permissions and history stay in the room. Including discussions requires an explicit backup option and an authorization check." (product p6)
- Problem: `screens.md` > `board.export` shows `Editable file (.blanco)` in the Export dialog, but omits the explicit `"Include discussions"` option and its authorization gate. A developer building the export dialog from `screens.md` will either omit discussion backup or include/exclude discussions without an explicit toggle and permission check.
- Fix: Add `[ ] Include discussions` (shown only when `Editable file (.blanco)` is selected and the user is authorized) to `docs/design/screens.md` > `board.export`.

### AG-07 Missing local file recovery and second-tab write-lease takeover UI are unspecified
- Severity: major
- Where: `docs/specs/product.md` > `Navigation (p4)`; `docs/design/screens.md` > `start`, `board.header`
- Source: "Offer import for a missing local file. Preserve entered data and offer retry after a failed request." (product p4); "Opening the same local file in another tab defaults to read-only and offers “Create copy.” A second tab can take over after the first releases its write lease. Detect stale leases following crashes." (product p22)
- Problem: `product.md` > `Navigation` omits `"Show placeholders while components load"`, `"Offer import for a missing local file"`, and `"Preserve entered data and offer retry after a failed request"`. In `screens.md`, there is no state for a missing local file (offering import), and `board.header` > `Local, second tab` only offers `"Create copy"` without specifying the UI for taking over a released or stale write lease.
- Fix: Add the missing p4 clauses to `docs/specs/product.md` > `Navigation`; add a `Missing local file` row (explaining the file is unavailable locally and offering `Import file`) to `docs/design/screens.md` > `start`; and add `"Take over editing"` (enabled when the first tab releases its lease or a stale lease is detected) to `screens.md` > `board.header` > `Local, second tab`.

### AG-08 Tablet touch targets, tablet overlay dimensions, and phone large-font sheet scrolling are unspecified
- Severity: minor
- Where: `docs/design/design-system.md` > `Breakpoints`, `Phone (measured, p8)`; `docs/design/tokens.json` > `size`
- Source: "Aim for at least 44 × 44 CSS px for primary phone targets." (product p25, Q-02); "Browser zoom and larger system fonts allow scrolling while keeping Done reachable." (product p25, Q-05); "Check widths of at least 360, 390, 768 and 1440 CSS px." (product p25)
- Problem: `tokens.json` defines `target.min` (44 px) for phone and `target.desktop` (32 px), leaving tablet (`600–1023 px`, verified at `768 px`) unspecified; using 32 px targets on a touch tablet violates touch ergonomics. `design-system.md` also omits the width/max-height of the tablet overlay panel and does not specify that the phone bottom sheet body scrolls between the object header and a sticky `Done` footer when large system fonts (`Q-05`) and the on-screen keyboard are open at `360 px` width.
- Fix: Specify 44 × 44 CSS px minimum targets whenever `pointer: coarse` or width `< 1024 px`, define the tablet overlay width (e.g., `320 px`), and specify internal scrolling of the phone bottom sheet body with a sticky `Done` footer.

### AG-09 Untested contrast pairs in tokens.json and secondary text on accent bars
- Severity: minor
- Where: `docs/design/tokens.json` > `contrast`; `docs/design/design-system.md` > `Colour`
- Source: "Target at least 4.5:1 contrast for normal text." (product p25, Q-05)
- Problem: `tokens.json` defines `accent.purple` (`#ddd9ee`), `accent.blue` (`#b6d8ed`), and `accent.green` (`#c4e5d3`) (used on Kanban column headers on p16), plus `text.link` on `surface.primarySubtle` (used on the `Plan B` chip on p21 and boundary label on p17) and `action.primary` on `surface.primarySubtle` (active tool icon on p7–p21), without testing them in `contrast`. Checking the hex values shows `text.secondary` (`#676478`) fails 4.5:1 on all three `accent.*` tokens (`4.15:1`, `3.82:1`, `4.22:1`), whereas `text.primary` (`#292735`) passes (`9.77–10.79:1`), and `text.link` on `surface.primarySubtle` passes (`5.01:1`).
- Fix: Add `["text.primary", "accent.purple"]`, `["text.primary", "accent.blue"]`, `["text.primary", "accent.green"]`, `["text.link", "surface.primarySubtle"]`, and `["action.primary", "surface.primarySubtle"]` to `docs/design/tokens.json` > `contrast`, and note in `design-system.md` that `text.secondary` must not be placed on `accent.*` surfaces.

### AG-10 Smaller omissions in product.md and inspector activity placement note in screens.md
- Severity: minor
- Where: `docs/specs/product.md` > `Navigation`, `Data and export`, `Desktop and phone`, `Quality`; `docs/design/screens.md` > `collab.activity`
- Source: "Document tools remain accessible during selection and leave text focus intact." (product p4); "List unavailable assets and allow retry or explicit export with placeholders." (product p6); "Show the latest author next to status. Activity entries link to objects." (product p7); "Zoom preserves usable touch targets." (product p8); "Cover portrait and landscape, tablets, keyboard and mouse, trackpad and stylus." (product p25)
- Problem: These clauses are omitted from `product.md` (most are captured in `screens.md`, except `"Zoom preserves usable touch targets"` and the p25 device/input matrix clause). Also, `screens.md` > `collab.activity` states `"The latest author is shown beside an object's status in the inspector (product p7)"`, whereas the p7 mockup renders `ACTIVITY: Ian moved the card` as a separate inspector row rather than inline next to `STATUS`.
- Fix: Add the missing clauses to `docs/specs/product.md`, and note in `docs/design/screens.md` > `collab.activity` that the p7 mockup places `ACTIVITY` in its own inspector row.

## Checked and found correct

- `docs/specs/product.md`: Commitments (p2, with R-01), Components and Local/shared modes (p3, with R-02), `E-01`–`E-06` and desktop shortcuts (p5), `C-01`–`C-08` and undo example (p9), Roles table and Save-state wording (p10, p22), `P-01`–`P-05` and extension acceptance (p11), Backend contract (p12, p24, with R-03/R-04), Embedding (p13), `D-01`–`D-05` (p22), `B-01`–`B-05` (p23), `Q-01`–`Q-06` core rules and performance targets (p25–p26), and `A-01`–`A-10` (p27).
- `docs/specs/domains.md`: `U-01`, `U-03`–`U-08` and the ER reference plugin against product p11 and p14–p21.
- `docs/design/tokens.json` and `docs/design/design-system.md`: Measured hex values match the mockups (`p7`, `p8`, `p14`–`p21`), 7-icon tool rail matches `p7` and `p14`–`p21` (with R-16 grouping for `E-03`), literal copy strings match `product p3–p22` and `arch p16` (with the `p8` vs `arch p16` attribution pattern reconciled), and `tools/design/contrast.test.js` passes all 52 existing assertions.

## Not checked

- Traditional Chinese edition (`docs/source/text/Blanco_Product_UX_Spec_ZH-TW.txt`) prose and UI copy.
- Architecture specification (`docs/specs/architecture.md`, `sync-and-server.md`) and `docs/design/Blanco_Software_Architecture_and_Interfaces_EN-p*.png` (outside this review's product and design fidelity scope).
