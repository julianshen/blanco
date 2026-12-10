# Blanco hands-on review 6 (closes polish round 2), build 07db2cb, 2026-12-10

Saved by the coordinator from the reviewer's hand-back. The screenshots and step files are not in the repo. Coordinator spot check: R1 is confirmed from screenshot 174 (the rectangle is a dot above its sheet).

## Coordinator close-out: what is deferred

Round 2 closes on this review. Nothing from review 5 is left unfixed. The four partly fixed items and the new findings move to polish round 3 (`docs/tasks/POLISH-ROUND-3.md`):

| Item      | Deferred to                       | What remains                                                                                                                                                                                 |
| --------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P8        | R3-0                              | Pan on the 10,000-object board is still slow on friday (262 ms per move at Fit). Pen moves are fixed. A-09 on a GPU is still unmeasured.                                                     |
| P9        | R3-0                              | Export adds "…" to a label that the canvas shows whole ("b…" against "b").                                                                                                                   |
| P14       | R3-0                              | Two identical white Stroke swatches, and mixed label sizes in the inspector.                                                                                                                 |
| P17       | R3-0                              | The outline's "move to frame" icon button has no visible label.                                                                                                                              |
| N15       | Later (G-23)                      | Connector routing around objects, as planned.                                                                                                                                                |
| R1 to R4  | R3-0, before any new feature      | Phone shape sheet zooms to 1%; objects placed in a section are not its members; Delete ignored after Select all with a "Connect to…" connector; shortcuts dead until the first canvas click. |
| R5 to R17 | R3-0 or the matching round 3 task | Polish items, listed in section 4.                                                                                                                                                           |

The owner has not reviewed these deferrals yet.

Independent hands-on review, compared with Miro and FigJam. I did not write any of the code under review. Everything below is what I observed.

**How it was driven.** The app ran on the Linux host `friday` (vite dev server, build `07db2cb`, headless Chromium, no GPU). The desktop page (1440 × 900) was driven with real `page.mouse` and `page.keyboard`. The phone page (390 × 844, touch, isMobile) was driven with CDP `Input.dispatchTouchEvent`. Screenshot numbers (`NNN`) are the numbered files of this run (176 in total); exports are `exports/*.png|svg`; the 69 step files are kept so the run can be repeated.

**Three deviations from the planned setup, none of which changed an action under test:**

- `window.__blancoTest` does not exist on this server (it is only installed when vite runs in `e2e` mode). State was read through a read-only reader that finds the editor in the React tree (`snapshot`, `camera`, `selection`). It was never used to perform an action.
- Browser downloads cannot be saved over this CDP connection. Exported files were captured from the blob the app hands to `URL.createObjectURL`.
- The phone page has its own storage, separate from the desktop page. P11 was therefore tested by resizing the desktop page to 390 × 844 and back.

## 1. Rating: 7.5/10 against Miro and FigJam (was 7/10 in reviews 4 and 5)

It moved up, by half a point. Every one of the 24 review-5 findings is fixed or partly fixed, and the ones that made ordinary desktop use feel wrong are properly gone: zoom is capped at 1% to 400%, every insert tool arms and then places where you click or drag, paste lands at the pointer, search steps with Enter, and the pen has widths, colours and a tap dot. Building a small workshop board (three sections, seven stickies, three shapes, three connectors, a title, export) now feels like a current whiteboard and logged no console errors while it was being built.

It did not move further because the round introduced or exposed four things a Miro or FigJam user would stop at:

- Objects placed inside a section do not belong to it, so moving or exporting the section leaves them behind (R2).
- On the phone, placing or editing any shape zooms the board to 1% and it looks empty (R1).
- Delete is ignored after Select all in one common sequence (R3), and shortcuts are dead on a freshly opened board until the canvas is clicked (R4).
- Connectors still cut straight through objects (N15), and panning the 10,000-object board is still very slow on this machine.

## 2. Review-5 findings P1 to P24, and N15

Counts: **20 fixed, 4 partly fixed (P8, P9, P14, P17), 0 not fixed.** N15 is still open, as expected.

| ID                                                                | Verdict      | Evidence                                                                                                                                                                                                                                                                                                                                                    | Shots                           |
| ----------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| P1 Zoom has no limits                                             | Fixed        | Ctrl+wheel, the Zoom in / Zoom out buttons, Ctrl+= / Ctrl+− and plain + / − (40 and 80 presses) all stop at 400% (camera zoom 4) and at 1% (0.01). The button at the limit is disabled with "At maximum zoom" / "At minimum zoom".                                                                                                                          | 004, 005, 006                   |
| P2 Tools don't let you choose where the object goes               | Fixed        | Sticky, Text, Rectangle, Ellipse, Diamond and Section all arm first. Click centres the object on the pointer, drag gives the exact rectangle, Enter places at the view centre, Escape disarms. Sticky button, click, type "never trust dns" gives one sticky with that text and no stray shortcuts. Full matrix in section 3.                               | 007–009, 013–042, 044           |
| P3 Paste ignores the pointer                                      | Fixed        | Ctrl+C, pointer at 1000,620, Ctrl+V: the copy is centred exactly on the pointer. With the pointer over the top-right chrome, it lands in the middle of the view (centre at 720,474).                                                                                                                                                                        | 047, 048                        |
| P4 Typing while Text is armed fires shortcuts                     | Fixed        | T then "note on" creates nothing; the letters only switch the armed tool. N then "abc" also creates nothing.                                                                                                                                                                                                                                                | 043                             |
| P5 Search: second Enter edits                                     | Fixed        | "/", "one", Enter steps "1 of 4", "2 of 4", "3 of 4"; Shift+Enter steps back; it wraps from 4 to 1; the editor never opens. The result bar has Back, previous, next, the count and Close, sits clear of the target, and Escape removes it.                                                                                                                  | 050, 051, 052                   |
| P6 Frame title over objects; top band drags the frame             | Fixed        | A sticky overlapping the title hides it (title is under objects). A drag starting 15 px inside the top of an empty frame draws a marquee and the frame stays. A drag on the border does nothing; a drag on the title moves the frame. The title turns from grey to dark on hover.                                                                           | 075, 086, 087, 089              |
| P7 Moved-to-frame objects land off-screen                         | Fixed        | Four stickies moved to a frame near the dock: the frame grew 210 → 376 → 560 → 744 px and the camera panned each time, so the moved sticky ended at y 662–822, above the dock.                                                                                                                                                                              | 091–094                         |
| P8 Very slow input on the 10k board                               | Partly fixed | Pen: 200 ms per move in review 5, now 34–38 ms per move with frame p50 16.7 ms. Remaining: pan is 262 ms per move at Fit and 624 ms per move at 30%; a marquee drag at Fit is 390 ms per move. friday numbers, no GPU.                                                                                                                                      | 105–109, 170                    |
| P9 Export does not clip text like the canvas                      | Partly fixed | Exported labels are now clipped with an ellipsis; nothing overflows or overlaps. Remaining: the export writes "b…", "c…", "d…", "o…" where the canvas shows a bare "b", "c", "d", "o" for the same objects.                                                                                                                                                 | 112, `exports/p9-selection.png` |
| P10 Lock icon in the selection bar does nothing                   | Fixed        | The bar shows an "Unlock" button; one click unlocks.                                                                                                                                                                                                                                                                                                        | 055, 058                        |
| P11 Fallback camera is saved                                      | Fixed        | Desktop camera 96% at offset 641, −501. At 390 × 844 the board opened at the fallback Fit (40%). Back at 1440 × 900 it reopened at 96%, 641, −501.                                                                                                                                                                                                          | 122, 123, 124                   |
| P12 Disabled items look enabled                                   | Fixed        | On a locked object, Bring forward, Send backward, Position and size and Delete are grey (rgb 103,100,120 against 41,39,53). Redo, Zoom in and Zoom out grey out when unavailable.                                                                                                                                                                           | 057, 003, 006                   |
| P13 Shape label edited top-left, shown centred                    | Fixed        | The editor is centred (text-align centre, 136 × 24 px in the middle of the shape); the text does not move between editing and display for rectangle, ellipse or diamond. See R5 for a new side effect.                                                                                                                                                      | 059–062                         |
| P14 Inspector mixes styles                                        | Partly fixed | Fixed: no CAPS labels, check marks fit their chips, Freehand shows Width and Stroke instead of "POINTS / READ-ONLY FIELD", Text align is a Left / Centre / Right control. Remaining: in the Stroke row "None" and "White" are two identical white circles; "Label / Fill / Stroke" are 11 px grey while "Pattern / Opacity / Other colours" are 14 px dark. | 068, 070, 071                   |
| P15 "Connect to…" between adjacent stickies                       | Fixed        | Touching stickies get a 160 px arrow with an arrowhead (top port to top port), not two dots. The list is left-aligned. The arrow lies on the stickies' top edge.                                                                                                                                                                                            | 072, 073, 074                   |
| P16 Only Hand has an icon in More                                 | Fixed        | Hand, Insert image and Section all have icons.                                                                                                                                                                                                                                                                                                              | 011                             |
| P17 Outline: connectors without endpoints; unlabeled icon buttons | Partly fixed | Connectors are listed as "S1 → Far note". Remaining: the "move to frame" icon buttons still have no visible label. They carry a native `title` of "Move to frame", which a headless screenshot cannot show, so a mouse user who waits gets a hint and a touch user gets none.                                                                               | 095, 096, 172                   |
| P18 "Back to outline" chip covers objects                         | Fixed        | After an outline jump the camera changed exactly once (1 change in 139 animation-frame samples). The target was centred in the free area; the chip sat at 25,87, about 320 px from it.                                                                                                                                                                      | 097                             |
| P19 New section lands across objects; uneven gaps                 | Fixed        | Sections are now placed where you click or drag. Move to frame lays objects out with a 16 px inset and 24 px gaps.                                                                                                                                                                                                                                          | 039–042, 094                    |
| P20 Pen has no colour or width                                    | Fixed        | Thin / Medium / Thick and 16 colours; stored as widths 1, 2, 4 and drawn accordingly; the choice is remembered.                                                                                                                                                                                                                                             | 063, 066, 067                   |
| P21 Phone: empty state under the top bar; Actions sheet           | Fixed        | The empty-state text is 18 px below the top bar (was 8). "Details" is a button like the others; Delete is red on pink.                                                                                                                                                                                                                                      | 125, 154                        |
| P22 "Your boards" below the examples; "Clear"                     | Fixed        | "Your boards" is above Examples; the buttons read "Rename" and "Delete board…".                                                                                                                                                                                                                                                                             | 101                             |
| P23 Large PNG gives no warning                                    | Fixed        | See the export table below: size readout, warning above 16.7 M px, refusal above 16,384 px a side, on desktop and phone.                                                                                                                                                                                                                                    | 113–116, 157, 159               |
| P24 Shortcut sheet lacks Fit, 100%, Frame                         | Fixed        | The sheet lists Zoom in or out (+ / −), Zoom to 100% (0), Fit (Shift+1) and Frame (F).                                                                                                                                                                                                                                                                      | 012                             |
| N15 Connectors cross objects                                      | Still open   | A connector from Alpha to Gamma runs straight through Beta and through the "Blocker" label; in the workshop board it runs across the "Dark mode" sticky.                                                                                                                                                                                                    | 074, 168                        |

**Owner decisions, judged as given.** Zoom range 1% to 400%: met. Arm, click, drag, Enter, Escape, return to Select, and Keep placing for Sticky: met. Unselected frame grabbed by its outside title only, and a marquee inside an empty frame: met. PNG warning and refusal thresholds: met (the 268,435,456 px rule can never fire on its own: 16,384 × 16,384 is exactly 268,435,456, so any image over the area limit is already over the side limit).

**"Pasted frame's title below the frame": confirmed not a bug.** Copying a frame with four stickies and pasting gave exactly one section and four stickies, no Text object, and the pasted frame's title is drawn above its top-left corner (099).

### Export dialog results (P23 and section C)

| Case                                         | Readout                                   | Result                                                                                                                                                               | Shots |
| -------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Small board, 2×                              | "1,684 × 1,626 px, about 10 MB in memory" | Downloaded PNG is 1,684 × 1,626                                                                                                                                      | 100   |
| 10k board, 0.5×                              | 2,858 × 3,901 px, about 43 MB             | No warning                                                                                                                                                           | 113   |
| 10k board, 1×                                | 5,716 × 7,801 px, about 170 MB            | Warning: "Large PNGs may fail on iPhone and iPad. Choose a lower scale or export a section."                                                                         | 114   |
| 10k board, 2×                                | 11,432 × 15,602 px, about 680 MB          | Same warning, Download enabled                                                                                                                                       | 115   |
| 10k board plus one sticky 1,100 px below, 2× | 11,432 × 18,208 px                        | Refused: "PNG would be 11,432 × 18,208 px. The limit is 16,384 px per side. Choose a lower scale or export a section." Download and Copy disabled; SVG still allowed | 116   |
| Phone, small board                           | "1,258 × 2,069 px, about 10 MB in memory" | Sheet fits the screen                                                                                                                                                | 155   |
| Phone, 10k board                             | Same readouts as desktop                  | Warning at 1× and 2×                                                                                                                                                 | 157   |
| Phone, 10k board plus one sticky             | 11,432 × 18,209 px                        | Refused in red, Download and Copy disabled                                                                                                                           | 159   |

## 3. Arm-then-place matrix

Desktop, at 100%. "Click" was at 500,380; "drag" was from 300,250 to 620,470; each case also checked that the tool returned to Select and that one undo removed the object.

| Tool      | Click                                                | Drag                        | Enter                     | Escape                                             | Phone tap                                                |
| --------- | ---------------------------------------------------- | --------------------------- | ------------------------- | -------------------------------------------------- | -------------------------------------------------------- |
| Sticky    | Pass (160 × 160 centred on the pointer, editor open) | Pass (320 × 220 at 300,250) | Pass (centred at 720,450) | Pass (nothing created, next click creates nothing) | Pass (tile, tap, sticky centred on the tap, sheet opens) |
| Text      | Pass (240 × 48 centred)                              | Pass                        | Pass                      | Pass                                               | Pass                                                     |
| Rectangle | Pass (160 × 120 centred)                             | Pass                        | Pass                      | Pass                                               | Placed, then **fails on R1** (camera goes to 1%)         |
| Ellipse   | Pass                                                 | Pass                        | Pass                      | Pass                                               | Placed, then **fails on R1**                             |
| Diamond   | Pass                                                 | Pass                        | Pass                      | Pass                                               | Placed, then **fails on R1**                             |
| Section   | Pass (480 × 320 centred, title selected for typing)  | Pass                        | Pass                      | Pass                                               | Pass (camera zooms to 68% to fit; see R8)                |

Shots: desktop 013–042; phone 126–128, 133–148.

Other arm-then-place checks:

- **Ghost preview.** Sticky, Rectangle, Ellipse, Diamond and Section show a ghost at the pointer (007, 023, 028, 033, 038). Text shows none (018). The drag preview is a plain lavender rectangle for every tool, including Ellipse and Diamond (025, 035).
- **Switching while armed.** N, R, T each re-arm the new tool; N then R then click gives a rectangle. Clicking the armed Sticky button again does not disarm it.
- **Typing while armed.** Creates nothing (P4).
- **Keep placing.** A switch in the hint chip. Three clicks gave three stickies, each opening its editor and taking the typed text; the first Escape closes the editor, the second returns to Select (045). It is off again the next time Sticky is armed.
- **Click on an existing object while armed.** A new sticky is placed on top (163).
- **Pen, desktop.** Tap gives a one-point stroke drawn as a dot (065). A 120-move stroke previews live (064). Thin, Medium, Thick and colour work (067).
- **Pen, phone.** The dock is replaced by Thin / Medium / Thick, Colour and Done (149). Tap gives a dot; a 75-move touch stroke previews live and is stored (150, 151).

## 4. New findings

### Severity P1 (blocks ordinary use)

**R1. Phone: opening a shape's sheet zooms the board to 1%.**

- Steps (a): phone test board. More, Shape, Rectangle (or Ellipse, Diamond). Tap the canvas.
- Steps (b): tap an existing rectangle, then Edit.
- Expected: the shape stays visible above the sheet, as a sticky or a text object does.
- Actual: in both cases the shape's sheet opens with its top at about y 75 and the camera zoom drops to 0.010, the minimum. In (b) it went from 0.546 to 0.010. It stays at 1% after Done, so the board looks empty. Fit recovers.
- The cause looks like the camera fitting the shape into the roughly 20 px left above the tall sheet; that is my reading, not something I confirmed in code.
- Reproduced 4 out of 4: placing each of the three shapes, and Edit on an existing rectangle. Shots 137, 138, 139, 142, 145, 173, 174.

### Severity P2 (hurts)

**R2. Objects placed inside a section do not belong to it.**

- Steps: desktop. Draw a section "Agenda". Arm Sticky (with or without Keep placing) and click four times inside the section.
- Expected: the stickies are members of the section, as in Miro frames and FigJam sections.
- Actual: they have no parent. Dragging "Agenda" by its title by 80 px moved only the frame; all four stickies stayed (162). Export, Section, "Agenda" previews an empty frame (169). The outline shows all three sections empty and lists every object under "Outside sections" (171, 172).
- The same holds for the rectangle, diamond and ellipse placed inside "Actions" and the three stickies placed inside "Ideas": 10 of 10 placed objects had no parent.
- An object dragged into a section does become a member, so the gap is only in placement. Shots 161, 162, 169, 171.

**R3. Delete and Backspace are ignored after Select all, once a connector was made with "Connect to…".**

- Steps: two stickies A and B. Select A, "⋯", Connect to…, pick B. Escape twice, click empty canvas, Ctrl+A (three objects selected), Delete.
- Expected: all three are deleted.
- Actual: nothing happens and there is no message. Keyboard focus is on the element named "Connector from Sticky note: A to Sticky note: B". "⋯", Delete works. The same sequence with a connector drawn by the Connector tool works.
- Reproduced twice. Shots 079, 080, 085; working menu path 082.

**R4. Shortcuts do nothing on a freshly opened board until the canvas is clicked.**

- Steps: open a board from the home page, by its link, by Blank board or by Import file. Press N (or T, D, 0).
- Expected: the tool arms, as it does in Miro and FigJam straight after load.
- Actual: nothing; focus is on the page body. After one click on the canvas the same key works.
- Verified directly with N after opening a board by its link and by its URL. The same thing explains three earlier misses in this run: T after Blank board, D after Import file and 0 after reopening a board all did nothing until the canvas had been clicked.

### Severity P3 (polish)

- **R5.** While an ellipse or diamond label is being edited, the shape is replaced by a white filled rectangle, so a freshly placed diamond looks like a rectangle until you finish typing (034, 036, 059, 062).
- **R6.** The pen panel (264 × 270 px) floats over the canvas above the toolbar for as long as the pen is armed, and strokes pass underneath it (064). Each finished stroke becomes selected, with a selection box and bar, while the pen is still armed (065).
- **R7.** Pen colours are the pastel sticky colours plus ink, white and three pale accents. A thin coral line on the pale background is barely visible (067). There is no saturated red or blue.
- **R8.** Phone: a new section's title has the caret at the start and is not selected, so typing "Sect" gives "SectUntitled section" (147, 148). On desktop the title is selected and typing replaces it.
- **R9.** With the inspector open, selecting several objects stacks one complete inspector per object, each with its own close button (080).
- **R10.** A text box is created 240 px wide and wraps instead of growing: "Team workshop: Q1 planning" became two lines (165, 168). There is no font size or bold control anywhere, so a board title cannot be made larger than body text.
- **R11.** Arming feedback is uneven: only Sticky shows the "Click or drag to place" hint, Text has neither hint nor ghost, and the cursor stays the default arrow for every armed tool (018, 023, 033). On the phone, no dock tile is highlighted while Text, a shape or Section is armed (133).
- **R12.** Export dialog: scale and "Transparent background" reset to 2× and on every time it opens; transparent is the default; after Download it closed on the small board but stayed open on the 10k selection export, with no confirmation either way (100, 111, 169).
- **R13.** The exported SVG names the Inter font without embedding it, so the PNG made on this machine uses a different sans face from the canvas (`exports/workshop-1x.png` against 168). On a machine with Inter installed this may not show.
- **R14.** While a sticky is being edited, a thin horizontal line crosses it near the bottom and overlaps the "You" label, because the editor is shorter than the sticky (009, 045).
- **R15.** The selection bar still covers a section's title (099, 164). Fit on a small board zooms to 148% and puts the content directly under the top chrome, with the selection bar squeezed between the two top pills (053).
- **R16.** Small differences from Miro and FigJam habits: Ctrl+0 does nothing (only 0 resets to 100%); a new sticky is always yellow, not the last colour used; Duplicate puts the copy 8 px to the left of the original (049); "Connect to…" has Cancel styled as a fourth list item (072); the shortcut sheet scrolls with no hint that there is more (012).
- **R17.** Phone, Text armed: a tap 3 px below an existing sticky selected and edited that sticky instead of placing text (131). Seen once.

## 5. Speed on the 10,000-object board (friday, headless, no GPU)

These are friday numbers. They are not a grade for A-09.

The fixture imports through the app's own Import file control as 8,000 nodes and 2,000 connectors. The stage was up about 1.5 s after choosing the file on desktop and about 1.2 s on the phone page, and the board opens at Fit, 9% (102, 156).

Each run sent 100 real mouse moves (30 for the last row). "Per move" is wall time per move as seen by the driver, which includes the round trip to the browser. "Pointer to frame" is measured in the page, from the `pointermove` event to the next animation frame. "Frame interval" is the gap between animation frames during the gesture.

| Gesture                          | Zoom    | Per move | Pointer to frame p50 / p95 | Frame interval p50 / p95 / max | Shots    |
| -------------------------------- | ------- | -------- | -------------------------- | ------------------------------ | -------- |
| Pen stroke, 100 moves            | Fit, 9% | 37.9 ms  | 3.3 / 4.5 ms               | 16.7 / 33.4 / 533 ms           | 105, 106 |
| Pen stroke, 100 moves            | 100%    | 33.7 ms  | 4.1 / 5.4 ms               | 16.7 / 16.7 / 483 ms           | 107, 108 |
| Pan (Space + drag), 100 moves    | Fit, 9% | 261.7 ms | 2.6 / 5.7 ms               | 33.3 / 250 / 333 ms            | 109      |
| Marquee drag (Select), 100 moves | Fit, 9% | 390.3 ms | 2.9 / 9.8 ms               | 33.3 / 600 / 6,533 ms          | 103, 104 |
| Pan (Space + drag), 30 moves     | 30%     | 623.8 ms | not measured               | 16.7 / 650 / 717 ms            | 170      |

Reading the numbers:

- The pointer-to-frame figure is small in every row because the app does its heavy work after that first frame. The per-move and frame-interval columns are the ones that show what a user would feel.
- The pen is the clear improvement: review 5 measured about 200 ms per move on this machine; it is now 34–38 ms and the stroke keeps up.
- Pan is not better than in review 5 (frame p50 33 ms, p95 250 ms at 9% then; the same now), and 30% is still the worst zoom.
- The 100-move pan at 30% did not finish inside the 60 s step limit, which is why that row has 30 moves. Its frame p50 of 16.7 ms is flattered by idle frames before and after the drag; the p95 and the per-move time are the honest figures for that row.

## 6. Works well

- **Arm then place.** Click, drag, Enter and Escape behave the same for all six tools, the object opens ready for typing, and one undo removes it.
- **Zoom.** Hard stops at 1% and 400% with disabled buttons that say why.
- **Paste at the pointer**, with a sensible fallback to the view centre.
- **Search stepping.** Count, wrap, Shift+Enter, and a result bar that stays out of the way.
- **Sections.** Outside titles, title-only grab, marquee inside, Move to frame with even spacing and a camera that follows.
- **Camera manners.** Opening the outline or the inspector pans the board so the selection is not covered; an outline jump is a single move that ends centred.
- **Lock.** Badge, Unlock button, greyed menu items, and a named notice when Delete is refused.
- **Pen.** Widths, colours, tap dot, live preview, on desktop and phone.
- **Export.** Size readout, warning and refusal with exact numbers and a way out; PNG, SVG and section export; correct arrowheads and margins.
- **Connector tool.** The target lights up with its port while dragging (167), and connectors re-route to the nearest ports when an object moves.
- **Phone.** Sticky and Text placement with the sheet, the pen bar, the Actions sheet with a destructive Delete, the Export sheet.
- **Home page.** "Your boards" first, clear Rename and "Delete board…".
- **Stability.** No console errors or page errors were logged in the three steps that built the workshop board. The export step was not monitored.

## 7. Not testable or not verified

- **Real devices.** Real touch, pinch, on-screen keyboard, safe areas and IME. The phone results come from an emulated 390 × 844 touch page in desktop Chromium.
- **GPU and A-09.** friday has no GPU; the speed numbers above are not a grade.
- **Shared mode.** Not running: remote drag, presence, sync states.
- **Safari and Firefox.** Not run. The iPhone and iPad canvas limit behind the export warning was not verified on a device.
- **The 268,435,456 px refusal.** It cannot be reached on its own (see the owner-decision note in section 2); only the side-limit refusal was seen.
- **A real 2× download of the 10k board.** The dialog was checked; the 11,432 × 15,602 file was not produced in this run.
- **Present** (and its "fit a frame up to 400%" rule), Insert image, Hand tool, dark mode, reduced motion, recent colours across boards.
- **Jumps stopping at 100%.** Search and outline jumps were only run on boards already at 100%, so the cap was not exercised from a higher zoom.
- **Two observations I could not pin down, not filed.** Twice the inspector reopened on a later selection after I had closed it with its X; a clean retest (open with Details, close with X, select another sticky) kept it closed. And in two screenshots taken while the pointer hovered a "move to frame" icon, the outline's "Present" button reads "present" (096, 172); in three others it reads "Present" (095, 175, 176) and the page text is "Present".
