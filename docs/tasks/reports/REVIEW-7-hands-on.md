# Blanco hands-on review 7 (closes polish round 3), 2026-12-13

Review 7 has two parts. The owner tested on an iPhone (Safari, build `b8fec43`) and on a desktop (Chrome, GitHub Pages, build `0626a4e`). Then a panel of four agents, Codex, Antigravity, OpenCode and Claude, each used the app on its own and then voted on design changes. The owner chose round 4 from the vote on 2026-12-14.

Panel material is in `review7/`:

- the brief: `PANEL-BRIEF.md`;
- the owner's notes: `owner-notes.md`;
- the four reports: `codex.md`, `antigravity.md`, `opencode.md`, `claude-reviewer.md`;
- the ballot: `BALLOT.md`;
- the tally: `TALLY.md`.

## Scores

| Reviewer    | Score  |
| ----------- | ------ |
| Codex       | 7/10   |
| Antigravity | 6.5/10 |
| OpenCode    | 6/10   |
| Claude      | 6/10   |

## Owner's findings and what the panel found

| Owner note                                                                   | Panel                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0: on plain http, Start a board shows `crypto.randomUUID is not a function` | The Pages build is HTTPS, so not reproduced. All agree a fallback ID is cheap (B16).                                                                                                                                                                       |
| 1: on the phone, can't resize or link; can't touch "the dot"                 | Confirmed. The phone has no resize handles, and Link… sits under More selection actions. "The dot" is most likely the purple add dots, which look small; one is off screen (B09, B10).                                                                     |
| 2: too few pen styles                                                        | Agreed, but most voters want the row made clear first (B04 before B05).                                                                                                                                                                                    |
| 3: double-tap doesn't edit                                                   | Confirmed on the phone. Desktop double-click does edit (B09).                                                                                                                                                                                              |
| 4: "Cancel" while adding a line is redundant                                 | It is the only way out, it discards nothing, and the label is wrong (B12).                                                                                                                                                                                 |
| 6: spacing                                                                   | The dock can cover the selection bar (B13). Pen presets have no gaps, and the export 1×/2× buttons are below 44 px (B21).                                                                                                                                  |
| D1: slow overall                                                             | Cause found for larger boards: every pan or zoom frame rebuilds the whole scene (`packages/konva/src/stage.ts:538-561`). With 128 stickies, pan and zoom fall 3–6 frames behind (B01).                                                                     |
| D2: objects and strokes trail the cursor                                     | Not settled. On a near-empty board Codex measured 1 frame and Claude about 0 extra frames against a control. OpenCode, on the phone, found no added lag. Antigravity measured 3–5 frames. A recording on the owner's Mac decides it (B03, then maybe B02). |
| D3: the pen row is unclear                                                   | Agreed by every reviewer: unlabelled presets, a stale pressed state, a terse "Thin · Ink" chip, and a toolbar that shifts (B04).                                                                                                                           |

## Process note

OpenCode loaded the Claude report before writing its proposals. The file was named `claude.md` on the Mac's case-insensitive file system, and OpenCode loaded it as a `CLAUDE.md` instruction file. This was the coordinator's naming mistake, and the file is now `claude-reviewer.md`. OpenCode's findings and measurements are its own. Its proposals are not counted as independent support.

## Round 4

The owner accepted the coordinator's recommendation: see `docs/tasks/POLISH-ROUND-4.md`.
