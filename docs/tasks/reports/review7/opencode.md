# Hands-on review 7 — opencode

Build: GitHub Pages `main` at `0626a4e`, tested 2026-12-13 with Playwright Chromium on friday (headless, no GPU, 60 Hz). Desktop was 1440 × 900. Phone was 390 × 844 with `isMobile`, `hasTouch`, dpr 3. Input was real browser input: `page.mouse`, `page.keyboard`, `page.touchscreen.tap`, and CDP `Input.dispatchTouchEvent` for touch drags. Screenshots are on friday under `/tmp/r7/`. IME, the on-screen keyboard, safe areas, real touch feel, GPU rendering and a 120 Hz display are **not verified**: I have no physical device.

## Summary

**Score: 6/10.** The desktop core loop is usable and quick on a small board: placement, editing, connecting, linking, alignment, undo/redo, lock/z-order, export and import all worked. The phone hides basic editing behind inspectors and a long Actions sheet, and a 128-sticky board exposes a performance problem: pan and zoom fall to roughly 20–30 fps because every camera change rebuilds the scene.

## Findings

| ID          | Area                           | What happened (steps)                                                                                                                                                                                                                                                                                                                                                                               | Severity | Evidence                                                                                                     |
| ----------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------ |
| opencode-01 | Performance, loaded board      | Duplicated one sticky 127 times, then hand-panned 60 moves and Ctrl+wheel-zoomed 30 steps. Idle frame gap was 16.7 ms. Hand pan: median 16.7 ms, p90 33.3 ms, max 50.1 ms; 45 of 211 frames over 33 ms. Zoom: median 16.7 ms, p90 50.0 ms, max 83.4 ms; 47 of 201 frames over 33 ms, 13 over 50 ms. Source confirms a camera change invalidates `shapesClean` and calls `shapes.destroyChildren()`. | major    | `/tmp/r7/loaded-dup.png`; measurement below; `packages/konva/src/stage.ts:538-561`                           |
| opencode-02 | Desktop grouping               | Selected four objects and pressed Ctrl+G: nothing happened. Selection actions have no Group. The command palette has no group command. Phone grouping works through Arrange > Group, so the desktop is the inconsistent one.                                                                                                                                                                        | major    | `/tmp/r7/group.png`                                                                                          |
| opencode-03 | Line and arrow styling         | Drew a line and a connector, then selected each. The selection bar offers only Details and Delete. Details exposes endpoint type and start/end x/y only: no stroke colour, width, dash or arrowhead.                                                                                                                                                                                                | major    | `/tmp/r7/line-selected2.png`, `/tmp/r7/line-details.png`                                                     |
| opencode-04 | Text placement                 | Desktop Text at 950,300 created the node at x=830, y=276; at 800,250 it created x=680, y=226. Phone tap at 200,500 created `core.text` at x=80, y=518.375, w=119, h=48. The text is centred, then auto-shrinks width, so it appears left of and below the tap.                                                                                                                                      | major    | `/tmp/r7/phone-text.png`; measured IDB poses                                                                 |
| opencode-05 | Phone direct manipulation      | In Select mode, drag starting on an unselected sticky does nothing; the view does not pan either. After selecting, drag works. Double-tap on a labelled sticky does not open an editor. A selected object has no resize handles. Details > Position and size does work: changing X from 40 to 120 committed “Set object pose” and updated IndexedDB.                                                | major    | `/tmp/r7/phone-doubletap.png`, `/tmp/r7/phone-position-size.png`, `/tmp/r7/phone-selected.png`               |
| opencode-06 | Phone link and add affordances | Link… is inside the sheet whose visible tab is “Actions” (accessible name “More selection actions”), not on the main selection bar. The four add dots have 44 × 44 hit areas, but look small and one was off screen: “Add sticky to the left” had x=-46 with a 44 px width.                                                                                                                         | major    | `/tmp/r7/phone-single-actions.png`, `/tmp/r7/phone-selected.png`                                             |
| opencode-07 | Phone export target sizes      | In the export sheet, the 1× button is 31 × 44 and the 2× button is 34 × 44. Other format/scope buttons are 44 px high. The switches themselves are 36 × 24, but each sits in a 44 px-high label, so the label is the click target. The scale buttons miss the 44 × 44 minimum.                                                                                                                      | major    | `/tmp/r7/phone-export-dialog.png`                                                                            |
| opencode-08 | Phone pen row                  | The three presets are unlabelled glyphs. Their only names are “Thin · Ink”, “Medium · Red” and “Thick · Blue” in `title`/aria. The 44 × 44 buttons are adjacent with no gap (x = 46, 90, 134). There is no opacity or dash choice.                                                                                                                                                                  | minor    | `/tmp/r7/phone-pen-row.png`                                                                                  |
| opencode-09 | Phone connector mode           | While connecting, the top bar shows only “Cancel” plus “Tap the source…” or “Tap the target…”. Cancel is the only explicit exit and reads like “discard”. After completion the bar disappears and shows the connection plus Details.                                                                                                                                                                | minor    | `/tmp/r7/phone-connector.png`                                                                                |
| opencode-10 | Pen tap creates a dot          | A single tap in Pen mode creates a zero-length `core.freehand` node with `points: [0,0]`. Clicking the canvas to dismiss the Pen settings can therefore leave an unintended dot.                                                                                                                                                                                                                    | minor    | `/tmp/r7/pen.png`; measured freehand node                                                                    |
| opencode-11 | Phone undo is buried           | The bottom bar is Select, Sticky, More. Undo and Redo are only inside the long More sheet, below view and grid settings. After a drag, undoing requires opening More and scrolling.                                                                                                                                                                                                                 | minor    | `/tmp/r7/phone-more.png`                                                                                     |
| opencode-12 | Examples and “Saved locally”   | Eight of nine gallery cards say “Placeholder view”. Opening Organization chart, Software architecture and Swimlane flowchart showed real plugin content. The boards start at head 0 / nodes 0 and synthesize content until an edit; “Saved locally” at that point does not mean the visible scene is in the board store.                                                                            | minor    | `/tmp/r7/gallery.png`, `/tmp/r7/example-organization-chart.png`, `/tmp/r7/example-software-architecture.png` |

What worked well:

- Desktop placement goes straight into editing; double-click edits labels; undo/redo is reliable.
- Connectors follow moved objects; align works; links to URLs and objects save and open.
- Lock, bring forward and send backward persist; unlocked objects move again.
- Export and import work: phone PNG 11,159 bytes at 384 × 384; desktop PNG/SVG and editable `.blanco` import reload correctly.
- Phone pen, highlighter, eraser and undo work; highlighter saves `{width: 8, stroke: "marker.yellow", highlighter: true}`.
- Phone group and Move by work; one nudge is one transaction, and Apply stays disabled because the arrows already commit.
- Phone Details > Position and size is a usable non-drag resize alternative once found.
- Wheel modes work when reached by keyboard: Mouse mode zooms on plain wheel, pans X on Shift+wheel, pans Y on Ctrl+wheel. The earlier “unclickable radio” was a hover-path artifact, not an occlusion bug.

## Latency

**Method.** friday headless Chromium, no GPU. For the phone I recorded capture-phase pointer timestamps and sampled the Konva node or layer position each animation frame; “lag” is input time to the first frame whose scene state reached that input. For the loaded desktop board I measured `requestAnimationFrame` intervals during real mouse input. This is input-to-scene/frame timing, not display presentation; it cannot tell how the owner’s Mac or iPhone renders.

**Phone small board (one sticky, pen, hand pan):**

| Gesture       | Input-to-scene lag                                              | Frame gaps                               |
| ------------- | --------------------------------------------------------------- | ---------------------------------------- |
| Sticky drag   | 0.2–0.7 ms                                                      | about 16.6 ms median                     |
| Pen stroke    | median 0.3 ms, max 17 ms                                        | median 16.7 ms, p95 17.7 ms, max 25.9 ms |
| Hand-tool pan | layer moved x 0→90, y 0→60; no added scene lag beyond one frame | median 16.6 ms, p95 17.6 ms, max 17.8 ms |

On a small board I found no app-added trail for drag or ink. The remaining gap is the browser’s canvas pipeline.

**Desktop loaded board (128 stickies, 1440 × 900):**

| Gesture              | Frames | Median  | p90  | Max  | Frames over 33 ms |
| -------------------- | ------ | ------- | ---- | ---- | ----------------- |
| Idle                 | 71     | 16.7 ms | 16.7 | 16.8 | 0                 |
| Hand pan, 60 moves   | 211    | 16.7 ms | 33.3 | 50.1 | 45                |
| Ctrl+wheel, 30 steps | 201    | 16.7 ms | 50.0 | 83.4 | 47 (13 over 50)   |

At 128 objects, pan and zoom run several frames behind input. The code path is likely the cause: in `packages/konva/src/stage.ts:538-561`, any camera change makes `shapesClean` false, so the shapes layer destroys and recreates every visible node. That cost grows with object count and also runs for camera-only changes.

Not measured: presentation latency, real GPU, 120 Hz display, phone frame timing on a physical device.

## Owner notes

| Note                                        | My view                                                                                                                                                                                                                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0 `crypto.randomUUID`                      | Not tested: the Pages build is HTTPS. A fallback ID or plain-language message is still the right fix for plain-http serving.                                                                                                                                                          |
| 1 Cannot resize or link on phone; “the dot” | **Agree; causes found.** There are no canvas resize handles. Link… is inside the Actions sheet. “The dot” is most likely an add dot: the hit areas are 44 px, but they look small and “Add sticky to the left” was off screen at x=-46. Details > Position and size works once found. |
| 2 Pen: too few styles                       | **Agree.** Phone exposes three presets over three widths × four ink colours, with no opacity and no dash.                                                                                                                                                                             |
| 3 Double-tap does not edit                  | **Confirmed.** Double-tap on a labelled sticky left the board focused; no textarea or inline editor appeared. Desktop double-click does edit.                                                                                                                                         |
| 4 “Cancel” while adding a line is redundant | **Agree on the wording.** While connecting, Cancel is the only explicit exit and reads like “discard”; after completion it disappears. Rename it to Done and let Escape exit.                                                                                                         |
| 5 Typing OK                                 | Agree on desktop. Phone IME and the on-screen keyboard are not verified.                                                                                                                                                                                                              |
| 6 Button size / spacing                     | **Partly confirmed.** Most phone buttons are 44 px; the export 1× and 2× buttons are 31/34 px wide. The switch rows are 44 px high. The three pen presets have no gap.                                                                                                                |
| D1 Slow overall                             | **Agree for a loaded board.** At 128 stickies pan and zoom fall to roughly 20–30 fps. Small-board drag and pen are immediate.                                                                                                                                                         |
| D2 Trails the cursor                        | **Not reproduced for drag/pen on a small board.** It is reproducible for pan and zoom on a loaded board, consistent with the full scene rebuild. Browser pipeline still adds the usual canvas delay.                                                                                  |
| D3 Pen style row not clear                  | **Agree.** Presets are glyph-only with the name in `title`/aria, and the row has no visible text labels.                                                                                                                                                                              |

## Design proposals

| ID          | Problem                                                     | Proposed change                                                                                                                                                                                                                                   | Effort | Who does it well   |
| ----------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------ |
| opencode-P1 | Camera changes rebuild every visible object (opencode-01).  | On a camera-only change, keep the nodes and update the layer transform. Rebuild only items whose level-of-detail band changes, or on zoom end. Cache text measurement and sticky bitmaps while moving. Add a 200-object pan/zoom frame-time test. | M      | tldraw, Excalidraw |
| opencode-P2 | Phone cannot directly move, edit or resize (opencode-05).   | Press-and-drag moves an unselected object. Double-tap edits text in place. Show corner resize handles with 44 px hit areas. Keep add dots but enlarge them and clamp them on screen.                                                              | L      | tldraw mobile      |
| opencode-P3 | Phone actions are hidden and split (opencode-06, -07, -11). | Put Link and Undo/Redo in the selection/bottom bar. Keep Actions for the long tail. Make the export 1×/2× buttons at least 44 × 44.                                                                                                               | S      | Miro mobile        |
| opencode-P4 | Pen row is unreadable and limited (opencode-08).            | Use a fixed-width pen chip that shows colour and width. Show presets as labelled swatches with spacing. Add opacity and dash. Make Esc close the popover only.                                                                                    | M      | FigJam, Excalidraw |
| opencode-P5 | No desktop grouping (opencode-02).                          | Add Group/Ungroup to the selection bar, context menu and palette, with Ctrl/Cmd+G and Shift+Ctrl/Cmd+G. Click selects a group; double-click enters it.                                                                                            | M      | Miro, FigJam       |
| opencode-P6 | Text lands away from the tap (opencode-04).                 | Place the caret at the tap point, or centre the text on the tap after auto-sizing. Do not re-centre on width shrink.                                                                                                                              | S      | Excalidraw, tldraw |
| opencode-P7 | Lines have no style controls (opencode-03).                 | Add stroke colour, width, dash and endpoint arrowheads to the line/connector bar. Anchor the bar beside the line, not on it.                                                                                                                      | M      | Excalidraw         |
| opencode-P8 | Phone connector “Cancel” reads as discard (opencode-09).    | Rename it to Done while in connection mode; keep Escape/Cancel as the abort path. Show the completed connection without a stale mode bar.                                                                                                         | S      | FigJam             |

## Limitations

- I saw the Claude report before writing my proposals.
- IME, on-screen keyboard, safe areas and real touch feel are **not verified**; no physical device.
- Performance was measured on friday headless with software raster and no GPU. The absolute frame times would be better on a Mac, but the per-object rebuild cost remains.
- I did not test the plain-http P0 case, Shared boards, or the owner’s Chrome/iOS browsers directly.

DONE review7-phase1 opencode

## Vote

| Item | Score 0–3 | Must be in round 4 | Reason (required for 0 and 3)                                                                                                             |
| ---- | --------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| B01  | 3         | yes                | Confirmed: 128 stickies drop pan to p90 33 ms and zoom to p90 50 ms, so this is the owner's D1 and blocks comfortable use of real boards. |
| B02  | 1         |                    | —                                                                                                                                         |
| B03  | 2         |                    | —                                                                                                                                         |
| B04  | 2         |                    | —                                                                                                                                         |
| B05  | 2         |                    | —                                                                                                                                         |
| B06  | 2         |                    | —                                                                                                                                         |
| B07  | 2         |                    | —                                                                                                                                         |
| B08  | 2         |                    | —                                                                                                                                         |
| B09  | 3         | yes                | The phone cannot drag an unselected object, double-tap to edit, or resize from the canvas, which are the basics the owner tried first.    |
| B10  | 3         |                    | Link and size are buried in Actions/Details, so promoting them is a small change that directly addresses the owner's phone blocker.       |
| B11  | 2         |                    | —                                                                                                                                         |
| B12  | 2         |                    | —                                                                                                                                         |
| B13  | 2         |                    | —                                                                                                                                         |
| B14  | 1         |                    | —                                                                                                                                         |
| B15  | 3         | yes                | Text currently lands about 120 px left and 42 px below the tap or click, so new text is visibly misplaced on both desktop and phone.      |
| B16  | 2         |                    | —                                                                                                                                         |
| B17  | 1         |                    | —                                                                                                                                         |
| B18  | 1         |                    | —                                                                                                                                         |
| B19  | 1         |                    | —                                                                                                                                         |
| B20  | 2         |                    | —                                                                                                                                         |
| B21  | 2         |                    | —                                                                                                                                         |
| B22  | 1         |                    | —                                                                                                                                         |
