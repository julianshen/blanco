# TASK-126: connectors that attach, follow and can be selected (bug round 1; G-21, G-22, G-24 part; guide p10–p12)

Read `docs/tasks/BUG-ROUND-1.md` (the test rule), `docs/specs/guide-backlog.md` rows G-21 to G-25
and conflicts K-10 and K-12, guide pages 10 to 12, and the existing connector code (search for
`core.connector` / `edge.put`). Hard rules 5, 6, 10 and 12 apply.

Repro from the review (build `5245901`, 1440 × 900): choose Connector, drag from inside a sticky to
inside a rectangle: a free line appears (inspector shows "Free point" for both ends); moving the
sticky leaves the line behind; clicking the line selects nothing (only the outline can select it);
More → "Connect to…" → clicking a target leaves a 10 px stub.

## Work

1. Creation: both click-source-then-click-target (guide p10) and drag from source to target
   attach each end to the object under the pointer (object body lets the app choose the side, a
   visible port fixes the side); blank canvas leaves a free end; Escape cancels a preview and
   returns to Select; during the gesture show a dashed preview, highlight the receiving object
   and the port that will capture the end. One gesture is one transaction (hard rule 6).
2. Attached ends follow their objects when moved or resized; deleting an object leaves that end
   free at its last position (guide p11).
3. Selection: a wider invisible hit area along the stroke (at least 12 screen px on mouse, 44 on
   touch); a selected connector shows endpoint handles; the default style is a 2 px solid stroke
   with an open arrow at the destination (guide p12, Blanco palette).
4. "Connect to…" from the selection bar and phone selection bar: pick a target by click or tap,
   or from a named list grouped by frame (keyboard and screen readers, guide p10); on confirm,
   announce "<source> connects to <target>" and select the new connector.

Write: `packages/editor`, `packages/geometry`, `packages/konva`, `packages/rules` (core connector
only), `packages/react` (selection bar Connect to… and phone selection bar only), new tests named
`connector-*.test.ts(x)` and `apps/demo/e2e/connector-*.test.ts`. Do not touch export or text
tool code. Never check out, restore or stash any file.

## Tests (pointer and keyboard driven; cite G-21, G-22, hard rules 6 and 12)

- Drag from a sticky to a rectangle: both ends attached; move the sticky: the line follows.
- Click source then target: attached; Escape mid-way cancels with no write.
- Click on the line's stroke selects it; endpoint handles appear.
- Connect to… by list with the keyboard only: attached, announced, focused.
- Delete the rectangle: the surviving end is free at its last position; Undo reattaches.
- Each test fails on `5245901` (say so). Mutations: drop the follow-on-move update; shrink the
  hit area to the stroke width. Each must fail.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: a connector between a sticky and a rectangle before and after moving the sticky,
selected with handles.

## Report

`docs/tasks/reports/TASK-126-codex.md`, Prettier-formatted, with the file list.
