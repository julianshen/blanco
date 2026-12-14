# Review 7 ballot

The coordinator merged the 31 proposals from the four phase 1 reports into 22 items. B21 comes from a finding, not a proposal. "Sources" names every proposal or finding an item came from. The owner decides after the vote.

**Independence note.** OpenCode's context loaded the Claude reviewer's report by accident: it was named `claude.md` and OpenCode loaded it as a `CLAUDE.md` instruction file. That was the coordinator's naming mistake. OpenCode's findings and measurements are its own, but its proposals overlap with Claude's and do not count as independent support.

**The latency measurements disagree** on a near-empty board. B02 and B03 exist because of this.

| Reviewer                      | Drag                                      | Pen          | Pan              |
| ----------------------------- | ----------------------------------------- | ------------ | ---------------- |
| Codex                         | 1 frame (5.4 ms median)                   | 1 frame      | 1 frame          |
| Claude                        | 0 frames beyond an immediate-draw control | 0 frames     | about 0.5 frames |
| OpenCode (phone, scene state) | no added lag                              | no added lag | at most 1 frame  |
| Antigravity                   | 5 frames (66.7 ms)                        | 3 frames     | 3 frames         |

Claude and OpenCode both measured 128 stickies: pan and zoom fall 3–6 frames behind, because every camera change rebuilds the scene (`packages/konva/src/stage.ts:538-561`).

## Items

| ID  | Item                                            | Proposed change                                                                                                                                                                                  | Effort | Sources                                                                    | Owner note |
| --- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------------------------------------------------------------------------- | ---------- |
| B01 | Pan and zoom slow on larger boards              | On a camera-only change, keep the Konva nodes and only update the layer transform. Rebuild on level-of-detail changes or at zoom end. Add a 200-object pan and zoom frame-time test.             | M      | claude-P1, opencode-P1, antigravity-P1 (part)                              | D1         |
| B02 | One extra frame on the pointer path             | Handle `pointermove` without waiting for the next animation frame, update the dragged node in place, and consider drawing predicted points (`getPredictedEvents`).                               | M      | antigravity-P1; mentioned by claude                                        | D2         |
| B03 | Measure on the owner's Mac before renderer work | Repeat drag, pen and pan on the owner's Mac on a sparse and a populated board at its real refresh rate, with a screen recording that includes the cursor.                                        | S      | codex-P7                                                                   | D1, D2     |
| B04 | Pen row is hard to read                         | Label the presets as swatch-plus-stroke chips with gaps. Make the current width and colour a clearly labelled Style button, mark which preset is being edited, and keep the toolbar width fixed. | S      | codex-P4, antigravity-P2, claude-P2 (part), opencode-P4 (part)             | D3         |
| B05 | More pen styles                                 | 8–12 colours, opacity and dash. Codex suggests clarifying the existing controls (B04) before adding more.                                                                                        | M      | claude-P2 (part), opencode-P4 (part)                                       | #2         |
| B06 | Group and Ungroup on desktop                    | Ctrl/Cmd+G and Shift+Ctrl/Cmd+G, in Selection actions, the context menu and the palette. Click selects the group; double-click enters it. Today it exists only on the phone, under Arrange.      | M      | codex-P5, antigravity-P3, claude-P4, opencode-P5                           | —          |
| B07 | Align and Distribute easy to find               | Put Align and Distribute in Selection actions and the palette for every multi-selection. Codex used Align; Antigravity could not find it after Ctrl+A.                                           | S      | antigravity-P3                                                             | —          |
| B08 | Line and arrow styling                          | Stroke colour, width, dash and start/end arrowheads on the line and connector selection bar, placed beside the line, not on it.                                                                  | M      | claude-P3, opencode-P7                                                     | —          |
| B09 | Phone direct manipulation                       | Press-and-drag moves an unselected object. Double-tap edits text in place. A selected object shows corner resize handles with 44 px hit areas. The add dots are larger and kept on screen.       | L      | claude-P5, opencode-P2, codex-P3 (double-tap), antigravity-P4 (double-tap) | #1, #3     |
| B10 | Phone selection bar shows Link and Size         | Put Link and size on the first selection surface. Hide controls that cannot act, such as Move to frame on a board with no frames.                                                                | S      | codex-P3, antigravity-P4, claude-P6, opencode-P3                           | #1         |
| B11 | Phone Undo and Redo always visible              | Undo and Redo stay in the phone header or bottom bar, not only in the More sheet.                                                                                                                | S      | claude-P6, opencode-P3                                                     | —          |
| B12 | Line mode exit wording                          | "Done" while waiting for a new source; "Cancel endpoint" while a source is pending. Leaving the mode keeps every completed line.                                                                 | S      | codex-P6, claude-P6, opencode-P8                                           | #4         |
| B13 | Selection bar never sits under the dock         | Use the dock's live bounds when placing the selection bar (for example after Align), and move or flip the bar until its buttons can be clicked.                                                  | M      | codex-P1                                                                   | #6 spacing |
| B14 | Phone object stays where it was placed          | After the label editor closes, put the new object back at the tap point unless the user moved the camera.                                                                                        | M      | codex-P2                                                                   | —          |
| B15 | Text lands where you click                      | Put the caret at the click or tap point, and don't re-centre when the width shrinks.                                                                                                             | S      | opencode-P6                                                                | —          |
| B16 | Board creation on plain http                    | Use a fallback ID, or explain in plain language before Start a board fails. Never show the raw error.                                                                                            | S      | codex-P8; noted by antigravity and claude                                  | P0         |
| B17 | Right-click on empty canvas                     | Menu with Paste here, Select all, Fit board and Grid at the pointer.                                                                                                                             | S      | antigravity-P5                                                             | —          |
| B18 | Visible minimap toggle                          | A Minimap button in the zoom toolbar next to Fit.                                                                                                                                                | S      | antigravity-P6                                                             | —          |
| B19 | Link shortcut and consistent labels             | Make the Link… shortcut work from both the canvas and the selection, and use "Sticky note" on both phone and desktop.                                                                            | S      | antigravity-P7                                                             | —          |
| B20 | Examples that show the product                  | Replace the "Placeholder view" examples with real boards or hide them. Fix "Ready offline" showing under the top bar.                                                                            | M      | claude-P7, opencode-12                                                     | —          |
| B21 | Phone export and pen target sizes               | The 1× and 2× export buttons are 31 × 44 and 34 × 44, below the 44 × 44 minimum (Q-06). Pen presets have no gaps. Tapping with the Pen leaves a zero-length dot.                                 | S      | opencode-07, -08, -10 (findings)                                           | #6         |
| B22 | Small desktop polish                            | Anchor menus to their trigger. Add `https://` to bare domains. Make Fit avoid the minimap and other overlays. Hide the "You" author label on single-user local boards and in exports.            | S      | claude-P8                                                                  | —          |

## How to vote

Add this at the end of **your own report**, under `## Vote`:

```
| Item | Score 0–3 | Must be in round 4 | Reason (required for 0 and 3) |
| B01 | … | yes/blank | … |
… one row for every item, B01 to B22 …
```

- 0 means "don't do", 3 means "do first".
- Mark at most 3 items "yes" under "Must be in round 4".
- Give one sentence for every score of 0 or 3.
- You may now read the other reports. Don't change your phase 1 sections.
