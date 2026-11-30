# TASK-60: who changed this (attribution, arch p16, TASK48-C02)

Write directories: `packages/session/src/contracts.ts` (the `Change` declaration only, with its
contract test), `packages/shared-client/src/`, `packages/local/src/` (only where it builds a
`Change`), and `packages/react/src/`. Do not edit `apps/server`, `apps/demo`, `plugins/*` or
`tools/`; they are under verification or in progress. Never check out, restore or stash any file.

Read: arch p16 in `docs/source/text/Blanco_Software_Architecture_and_Interfaces_EN.txt` (the
attribution line "Ian just updated this card." and "Show Deleted ... "); `docs/design/design-system.md`
the phone sheet mockup ("● Ian just moved this…" attribution line), the Copy table entry and the
note on the pattern "{name} just {verb} this {object}" with the verb from the command's history
description (P-03), and "Rules for new copy" ("Name the object and the person. 'Yuki deleted
TR-46'"); `packages/model/src/wire.ts` `CommitFrame.actor`; `packages/session/src/contracts.ts`
`Change`; `docs/reviews/DISPOSITION.md` (the attribution item); the TASK-48 drafts banner, which
shows "Deleted" without a name today. CLAUDE.md hard rules 2, 3, 7.

## Behaviour `[draft]`

- **Contract:** `Change` gains an optional attribution for remote changes: the `Actor` (id and
  name) and the transaction's history description when the authority sent one. Local changes
  carry none. Never Konva or Yjs types (hard rule 2).
- **Shared adapter:** fills it from `commit.actor` and the description; corrections keep the
  original author. **Local adapter:** single user, leaves it absent.
- **UI:** the object's phone sheet and desktop panel show an attribution line for the latest
  remote change to that object, "{name} just {verb} this {object}" with the verb from the history
  description, fading after a short time `[draft]`; the drafts banner names the person for a
  remote deletion ("Yuki deleted {object}"). Text uses the caption style and the Copy table; the
  line never steals focus or remounts an input (hard rule 7). Two providers stay independent
  (hard rule 3).

## Tests

Unit: shared adapter sets attribution from a commit frame and not for local or own commits;
local adapter leaves it absent; react shows the line for a remote change and not a local one,
clears it after the timeout (fake timers), keeps the focused input, and the drafts banner names
the deleting member. Contract test updated. List new strings.

## Report

`docs/tasks/reports/TASK-60-codex.md`, Prettier-formatted, with scoped done-check output.
