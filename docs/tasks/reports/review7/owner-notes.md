# Hands-on review 7 — raw notes (owner, iPhone Safari, build b8fec43, 2026-12-13)

Served from friday over Tailscale with a self-signed HTTPS certificate.

| #   | Area                  | Owner's words (paraphrased)                                             | Coordinator note                                                                                                                                                                          |
| --- | --------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0  | Plain http            | `crypto.randomUUID is not a function` on Start a board                  | Insecure origin only. Raw error text shown to the user. Round 4: fallback ID or a plain-language message.                                                                                 |
| 1   | Edit on phone         | Cannot resize or link; cannot touch the dot; not sure how to link       | Phone has no resize handles (reverted from TASK-155, owner option). "Link…" exists only under "More selection actions" (`phone-toolbar.tsx:672`): not discoverable. "The dot" to confirm. |
| 2   | Pen style             | Works; too few style choices                                            |                                                                                                                                                                                           |
| 3   | Shape labels          | Must use the Text tool to label a shape; double-tap does not edit       | No double-tap-to-edit on phone.                                                                                                                                                           |
| 4   | Lines                 | Adding shapes is fine; "Cancel" button while adding a line is redundant |                                                                                                                                                                                           |
| 5   | Typing                | OK                                                                      |                                                                                                                                                                                           |
| 6   | Button size / spacing | Sizes OK; spacing needs care                                            | Where: to confirm.                                                                                                                                                                        |

## Desktop (GitHub Pages, build 0626a4e)

| #   | Area           | Owner's words (paraphrased)     | Coordinator note                                           |
| --- | -------------- | ------------------------------- | ---------------------------------------------------------- |
| D1  | Performance    | Slow overall on desktop         | Which actions, board size, machine and browser: to confirm |
| D2  | Pointer lag    | Does not follow the cursor well | Drag, pen, or pan: to confirm                              |
| D3  | Pen style menu | Not clear                       | What is unclear: to confirm                                |

Owner follow-up: D1 slow for all actions; D2 objects and strokes trail the moving cursor; D3 pen style row not easy to understand.

Coordinator probe (owner's Chrome 158, macOS, 14 cores, dpr 1, blank board with one sticky): idle frames steady at 16.7 ms, no long tasks. Script-dispatched pointer events did not drive a drag, so input-to-paint latency was not measured. Pen row screenshot: `review7-pen-row.jpg` (three unlabelled line glyphs, a colour swatch, then "Thin · Ink").
