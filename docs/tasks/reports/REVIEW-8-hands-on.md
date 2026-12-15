# Blanco hands-on review 8 (closes polish round 4)

Review 8 has two parts:

1. The coordinator ran the live site at build `a390217` in emulated browsers, on 2026-12-15. This part is done and recorded here.
2. The owner tests on a real iPhone and Mac. This part is pending, and the report gets a section for it when the owner's notes arrive.

The owner's first impression on the phone, before part 1, was "looks better".

## Part 1: emulated browsers

### Setup

| Item        | Value                                                                                                                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build       | GitHub Pages, `a390217` (all of round 4, #33–#38)                                                                                                                                         |
| Engines     | Playwright 1.65.1: WebKit 27.2 (Safari's engine) and Chromium, inside the `mcr.microsoft.com/playwright:v1.65.1-noble` image on friday                                                    |
| Phone       | Playwright's iPhone 15 preset: 393 × 659 CSS px (Safari's visible area), 3× pixel density, touch input, iOS Safari user agent                                                             |
| Desktop     | 1440 × 900, real mouse and keyboard input                                                                                                                                                 |
| Phone input | Scripted `pointerType: "touch"` pointer events. A harness shim makes `setPointerCapture` do nothing for the fake pointer ID, because WebKit rejects capture for a pointer no finger owns. |

The iPhone Simulator was not available: the coordinator's process cannot reach `CoreSimulatorService`. The owner may set it up later.

### Round 4 features: results

| Feature                                                       | Phone (WebKit)                                               | Desktop (Chromium and WebKit)                                      |
| ------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------ |
| Start a board                                                 | Pass                                                         | Pass                                                               |
| Drag an object that isn't selected (B09)                      | Pass: it moves and ends up selected                          | Pass                                                               |
| Double-tap or double-click to edit text in place (B09)        | Pass: the editor opens on the canvas and no sheet opens      | Pass                                                               |
| Corner handle resize (B09)                                    | Pass: the Size sheet then shows W 213, H 232                 | Pass                                                               |
| Link and Size on the first surface of the selection bar (B10) | Pass                                                         | n/a (desktop selection toolbar)                                    |
| Pen row: labelled presets and the Style control (B04)         | Pass: Pen, Ink/Red/Blue, Pen style, Done. Preset 2 draws red | Pass: "Presets: Thin · Ink / Medium · Red / Thick · Blue", Style ▾ |
| Pan and zoom (B01)                                            | Not driven                                                   | Pass: wheel pan, Space-drag pan, Ctrl+wheel zoom                   |
| Export                                                        | Works, but see F4                                            | Pass                                                               |

### Frame timing on desktop

All runs were headless, with software rendering and no GPU. Compare the two engines with each other; the numbers are not real-world frame times.

| Gesture                               | Chromium, p90 | WebKit                                                                |
| ------------------------------------- | ------------- | --------------------------------------------------------------------- |
| Drag a sticky                         | 16.7 ms       | p50 26–28 ms, p90 32–33 ms                                            |
| First resize in a session             | 16.7 ms       | **one frame of 546–595 ms, in 4 of 4 runs, with no network requests** |
| Later resizes                         | 16.7 ms       | p90 about 44 ms, max up to 154 ms                                     |
| Pen stroke                            | 16.7 ms       | p90 17 ms, max 53 ms                                                  |
| Wheel pan, Space pan, Ctrl+wheel zoom | 16.7 ms       | p90 19–33 ms, max up to 95 ms                                         |

### Findings

| #   | Finding                                                                                                                                                                                                                                                                                                                                 | Where                | Kind           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | -------------- |
| F1  | When a phone add dot has no room on its own side, `freePlace` moves it to the nearest free spot on any side (`packages/react/src/quick-add.tsx:173-182`). After a resize near the right edge, "Add sticky to the right" sat above the sticky and "Add sticky below" sat to its left. A dot's position then no longer says what it adds. | Phone                | Bug            |
| F2  | In WebKit, the first resize of a session blocks the main thread for about 0.6 s, and drags run at about 30 fps. Chromium stays at 60 fps on the same build. This needs a check in real Safari with a GPU before anyone works on it.                                                                                                     | Desktop, WebKit only | Performance    |
| F3  | "Add a sticky" places the new sticky partly under the header (top edge at y ≈ 55), which covers its top corner handles. The inspector sheet that opens with it hides the rest.                                                                                                                                                          | Phone                | UX             |
| F4  | The Export dialog is 37 px taller than Safari's visible area. You have to scroll inside it to reach Close, Copy and Download; the footer is not pinned.                                                                                                                                                                                 | Phone                | UX             |
| F5  | Opening Size focuses the X field straight away. On a real iPhone this probably raises the keyboard over the sheet.                                                                                                                                                                                                                      | Phone                | Owner to check |
| F6  | "Actions" on the selection bar has a larger font and a white fill, unlike Edit, Size and Link.                                                                                                                                                                                                                                          | Phone                | Visual         |
| F7  | On the Kanban example, the "Preparing offline use…" status shows above the header at y ≈ 10.                                                                                                                                                                                                                                            | Desktop              | Visual         |
| F8  | In the Pen style popover, "Thick" wraps onto a row of its own.                                                                                                                                                                                                                                                                          | Phone and desktop    | Minor          |

The desktop dots sitting off-centre is not a finding. Each dot is placed ¾ of the way along its side by design (`SIDE_FRACTION`, TASK-148).

### Not verified

- How real iOS turns finger touches into pointer events.
- The on-screen keyboard, safe areas and Safari's collapsing toolbar.
- Real Safari and Chrome frame times with a GPU.
- Cursor lag on the owner's Mac (R4-0).

## Part 2: owner (pending)

1. R4-0: a screen recording on the Mac of drag, pen and Space-drag pan, on a blank board and on an example board.
2. iPhone retest:
   - drag without selecting first;
   - double-tap to edit;
   - corner handles;
   - Link and Size;
   - the pen row and Pen style;
   - Export;
   - F3, F4 and F5 above.
3. Optional: drag and resize a sticky in Safari on the Mac, to confirm or rule out F2.

## Round 5

The draft plan is `docs/tasks/POLISH-ROUND-5.md`.
