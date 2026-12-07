# Blanco hands-on re-review 5 (closes polish round 1), build 5c4f076 (app code = fa703a2), 2026-12-08

Saved by the coordinator from the reviewer's hand-back. Screenshot numbers refer to the reviewer's run on friday; the images are not in the repo. Driven on friday (Linux, headless Chromium, no GPU) through the step runner. The desktop page (1440 × 900) used real `page.mouse` and `page.keyboard`. The phone page (390 × 844, isMobile) used CDP touch events (`Input.dispatchTouchEvent`), because Playwright's `tap()` refuses to run when the client is attached over CDP. Screenshots are `NNN-*.png`, numbered by the runner. Exports are in `exports/` and step files in `steps/`.

Coordinator spot checks: P1 (084, zoom at 1,122,500% with an empty board) and P3 (133, the paste lands under the top-right pill) are confirmed from the screenshots. Also in 133, not raised by the reviewer: the pasted frame's title "Q3 planning notes" is drawn below the frame, not above it. To check.

## Rating: 7/10 against Miro and FigJam (unchanged)

The look has improved a lot. Paper stickies with soft shadows, the halo selection, frames with outside titles, dark toasts, the colour grid, the export dialog with preview and the phone sheets now read like a current whiteboard (003, 016, 054, 118, 026, 096). Every review-4 bug that could be tested is fixed or mostly fixed. It stays at 7 because ordinary use still hits things Miro and FigJam don't do:

- Zoom has no limits: it reached 1,122,500% and 0%, and the board disappeared (084, 085).
- Shape and sticky tools insert at a "free spot" instead of letting you click or drag to place; the Text tool waits for a click (015, 029, 030, 066).
- Paste lands under the top-right chrome (133).
- Connectors cut through objects (N15).
- Frame titles are painted over objects (123).
- Input is very slow on the 10k board on this machine.

## Review-4 items

- **N7, Move to frame placement:** fixed together with M3 (048–052).
- **N15, connectors cross objects:** broken, deferred to polish round 2 (034–036, 064).
- **M3, full frame grows:** fixed. The frame grows downward one row at a time (049–052, 054).
- **M10, phone Fit text:** fixed for stickies and text objects (102). Partly: at the K7 fallback fit, shape labels are hidden while sticky text draws at about 5 px (115).
- **N17, colour swatch:** fixed (118).
- **N18, custom colour:** fixed. The hex value is prefilled, Apply and Cancel are styled, and a dark fill gets white ink (121, 122).
- **K1, focus left on the toolbar:** fixed. Space+drag pans after Zoom out; after Shapes → Ellipse, arrows nudge and Delete deletes (008, 009, 013–015).
- **K2, section left/top resize:** fixed (044–046).
- **K3, locked delete notice:** fixed. It shows a readable name, times out, and a lock badge appears (018–020). New P10: the lock icon in the selection bar looks like a button but does nothing (021).
- **K4, outline jump:** fixed, with the 100% cap and Escape to return (058, 060, 061).
- **K5, raw token in the inspector:** fixed; it now reads "Outline grey" (136).
- **K6, Connect to… names:** fixed. The list shows "(1 of 2)" and "(2 of 2)", and the dialog sits clear of the objects. Partly: nothing shows which object is "1" (022).
- **K7, desktop camera on a phone:** fixed; it falls back to Fit (115). New P11: the fallback camera is saved, so the desktop then opens at 31% in the top-left corner (116). A sliver of content still counts as visible (113).
- **K8, toast after undo:** fixed (023, 024).
- **K9, export margin and arrowheads:** fixed (`exports/board-2x.png`, `board.svg`).
- **K10, Escape closes Export:** fixed, and focus returns to Export (026, 027).
- **K11, duplicate-section camera:** fixed (055, 056).
- **K12, overlapping arrowheads:** fixed (036).
- **K13, text box width:** fixed (070).
- **K14, phone Export sheet:** fixed (103).

Counts: 17 fixed, 2 partly fixed (K6, M10), 1 broken (N15). K3 and K7 picked up new side effects, filed as P10 and P11.

## Polish round 1 "Also fixes" and the guideline v2 §8 gates

**Canvas items (TASK-131):**

- Sections no longer rotate: fixed (044).
- Section titles small and faint: partly. The title is outside the frame but still about 13 px and grey (054).
- Drop-target highlight: fixed (042).
- New section title opens for editing: fixed (038).
- Multi-select union box: fixed (129).
- Lock badge: fixed (018).
- Default text size: fixed (070).

**Chrome items (TASK-132):**

- Toolbar buttons stay grey after insert: partly. The desktop Sticky button is grey right after an insert (006), and the phone Sticky tile is grey while Select is active (093, 097).
- Selection bar covers neighbours: partly. It hides a connector arrowhead (048) and covers the section title (043).
- More menu covers the selection: fixed (017).
- Fit menu at the window edge: fixed (053).
- Copy consistency: partly. The Export dialog still uses "Close board files" as its close label, and the outline lists connectors only as "Connector" (026, 057).
- Search closes on pick and the Back chip stays: partly; see P5 (063–068).
- Two buttons named "More": fixed (017).
- Recent colours shared across boards: not tested.
- Imported boards keep the source title: unchanged (080).
- Phone tap opens the full inspector: fixed (104, 105).

**§8 gates:**

- 8.2 sticky shadows, ink contrast and export parity: pass by eye (122, `board-2x.png`). See P9 for a text-clipping difference in export.
- 8.3 selection halo and handles: pass.
- 8.5 inspector stays closed for stickies and shapes: pass.
- 8.6 toasts and Escape/focus return: pass.
- 8.7 empty state: pass on desktop; crowded under the top bar on the phone (093).
- 8.8 frames and Pen parity: pass.
- 8.9 outline rows: pass.
- 8.10 phone dock and More tiles: partly (098).
- 8.11 export dialog and shortcut sheet: pass. The shortcut sheet omits Fit and frame keys (025).
- 8.12 reduced motion: not verified.

## Reviewer checklist

- **Long pen stroke:** on a small board, 240 moves over 9.2 s; the live stroke kept up and the stored stroke has 241 points (`scene.json` in `board.blanco`). On the 10k board at 107%, only 24 pointer moves were processed in 5.8 s, about 200 ms each. Frame intervals during the stroke: p50 16.8 ms, p95 267 ms (089, 090).
- **Pen tap:** creates nothing (073).
- **Large PNG export:** the 10k board at 2× produced 11,432 × 15,602 px (40.6 MB) in about 9 s. The dialog showed no size or warning, although that is about 178 M pixels against Safari's ~16.7 M limit (091, 092, `exports/big-thumb.png`, `big-crop.png`). Safari not verified.
- **Remote drag:** not testable.
- **Sticky shadows while panning** (10k board, Space+drag, requestAnimationFrame intervals):
  - 107%, full detail: p50 33.4 ms, p95 167 ms.
  - 28%, compact detail: p50 367 ms, p95 633 ms.
  - 9%, overview: p50 33 ms, p95 250 ms.
  - The cost follows the number of visible objects, not the shadows (086–088).
- **A-09 on real hardware:** not verified (friday is headless with no GPU).
- **TASK-131 leftovers:** the frame title is still painted over an overlapping sticky (123). The hover colour is still missing (125, 126). A drag starting 15 px inside the top of an empty frame still moves the frame and its members (127, 128; undone).
- **TASK-133b leftovers:** the Undo tile still touches "Snap to grid", and the disabled Redo still has no fill (098).

## New bugs

### Severity P2 (annoying)

**P1. Zoom has no limits.** Desktop.

- Steps: Ctrl+wheel up several times, or press Zoom in repeatedly.
- Expected: a cap around 400–800% and a floor around 5–10%, as in Miro and FigJam.
- Actual: 10,050%, then 30,671%, then 1,122,500%. Zooming out reaches "0%" and the content disappears (082, 084, 085). Fit recovers.

**P2. Shape and sticky tools don't let you choose where the object goes.** Desktop.

- Steps: press R, or use Shapes → Rectangle or the Sticky note button, then click or drag where you want the object.
- Expected (Miro and FigJam): the tool arms, then a click places the object or a drag sizes it.
- Actual: the object is inserted at once at a free spot, often touching neighbours (013, 029). The click or drag then deselects it or starts a marquee (030). After the Sticky button, the click also closes the new sticky's editor, so typed text runs as shortcuts and creates more stickies (004, 005, 007).
- The Text tool waits for a click instead (066, 069), and so does the phone Sticky tile (094).

**P3. Paste ignores the pointer.** Desktop.

- Steps: select objects, Ctrl+C, move the pointer to an empty spot, Ctrl+V.
- Expected: pasted at the pointer or in view.
- Actual: pasted at the top right, under the Search/Export pill and partly off-screen (133).

**P4. Typing while the Text tool is armed fires shortcuts.** Desktop.

- Steps: press T, then type without clicking.
- Actual: "n" creates a sticky that receives the rest of the text, while the Text tool still shows as active (066, 067).

**P5. Search: a second Enter edits instead of going to the next match.** Desktop.

- Steps: press /, type "item", Enter (jumps to the first result), Enter again.
- Expected: the next match.
- Actual: the sticky opens for editing (064).
- The result bar stays after Escape and later actions, covers objects, and has no "n of N" count (063, 065, 068).

**P6. Frame title over objects, and the top band of a frame drags the frame.** These are the TASK-131 leftovers (123, 127).

**P7. Moved-to-frame objects land off-screen.** When a frame grows, the moved sticky ends up under the dock and the camera does not follow (050, 052).

**P8. Very slow input on the 10k board on friday.** About 200 ms per pen move, and a pan p50 of 367 ms at 28%. Not verified on a GPU (089).

### Severity P3 (polish)

- **P9.** Export does not clip text the way the canvas does. On the 10k fixture, labels overflow and overlap in the PNG (`exports/big-crop.png` vs 086).
- **P10.** The lock icon in a locked object's selection bar looks like a button but does nothing when clicked. Unlocking is only in the "…" menu (021).
- **P11.** The K7 fallback camera is saved, so the desktop later opens at 31% in a corner (116).
- **P12.** Disabled menu items and the disabled Redo look the same as enabled ones. The Fit menu does grey out a disabled item, so the style exists (047, 016, 053).
- **P13.** A shape's label is edited top-left aligned but displayed centred (031, 033).
- **P14.** The inspector mixes styles:
  - CAPS labels next to sentence-case labels.
  - Check marks overflow their chips.
  - Two identical white swatches.
  - Freehand shows "POINTS / READ-ONLY FIELD" with no value.
  - Text "ALIGN" is a free text box containing "left" (136, 075, 100).
- **P15.** "Connect to…" between adjacent stickies draws a 5 px connector that shows as two overlapping dots, and its list items are centred (023, 022).
- **P16.** In the More menu, only Hand has an icon (037).
- **P17.** The outline lists connectors with no endpoints, and the ↰ icon buttons have no visible label (057).
- **P18.** The "Back to outline" chip covers objects (058).
- **P19.** A new section can land across connectors and touch other objects. Move to frame leaves an empty top band and uneven gaps (038, 050).
- **P20.** The Pen has no colour or width choice, and width is a bare number field (072, 075).
- **P21.** On the phone, the empty-state text sits 8 px under the top bar. The Actions sheet shows "Details" as plain text, and Delete is not styled as destructive (093, 105).
- **P22.** "Your boards" sits below nine example cards, off-screen, and "Clear" is an unclear label for deleting a board (079, 110).
- **P23.** Large PNG export gives no size or memory warning (091).
- **P24.** The shortcut sheet lacks Fit, Zoom to 100% and Frame (025).

## Works well

Sticky typing and phone sheet editing; selection halo and handles; drop-target highlight; section resize; Move to frame with growth; Lock notice; Connect to… names; outline and search jumps capped at 100%; align with undo; copy, paste, delete and reload persistence (135); custom colour with contrast-aware ink; PNG, SVG and .blanco export with margins and matching arrowheads; 10k import in about 6 s; phone Fit with readable text; phone compact selection bar, touch move and pan; phone Export sheet.

## Not testable or not verified

- Remote drag and presence (shared mode not running).
- A-09 on real hardware.
- Real touch, pinch, IME, on-screen keyboard, safe areas.
- Safari and iOS canvas limits; Firefox.
- Reduced motion, dark mode, Present, Insert image, Split view, Hand tool.
- Recent colours across boards.
- Phone Move to frame camera.
- Keyboard-only outline jump.
- Console errors.
