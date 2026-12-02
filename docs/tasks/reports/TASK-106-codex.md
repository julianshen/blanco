# TASK-106 UI direction and theme tokens

R-27 records the owner's 2026-12-02 acceptance of all four decisions. The desktop
header uses a single row and moves the six secondary entries into More. Radix supplies
the React overlay primitives. Inter and Noto Sans TC are the self-hosted UI fonts.
Lucide (`lucide-react`, ISC licence) is the icon set for `packages/react` and
`apps/demo`, with 20 px icons and a 1.75 stroke width.

The design system and `board.header` describe the action locations, floating chrome,
button hierarchy, elevation rings and status copy. R-27 links to R-14 and R-16 for
the proposed working details and toolbar grouping. TASK-107 owns component and icon
dependency changes. TASK-108 owns font installation and offline and export checks.

## Tokens and checks

The theme adds eleven tokens with `source: proposed`. The public theme exports the new
`font.ui` and `shadow` group. It also exposes the extra-large radius, icon size and
stroke, ghost-button fill, and the decorative canvas dot colour, size and spacing.
All 24 measured colour entries matched the base revision exactly.

The contrast matrix covers primary and secondary text, functional icons and focus on
the ghost-hover surface. The canvas dots are excluded from the 3:1 graphic check
because the Q-01 texture conveys no state, boundary or action. The design system
pairs each elevation shadow with a 1 px `border.subtle` ring.

The new public-theme regression failed before the generator and export changes.
After regeneration the focused tests passed, including the byte-for-byte generator
check and the new contrast pairs.

```text
$ node tools/design/generate-theme.mjs
$ npm run test -- tools/design/theme.test.js tools/design/contrast.test.js
Test Files  2 passed (2)
     Tests  65 passed (65)
```

## Repository check

The full check ran in a disposable copy of `b0d9312` with the TASK-106 files overlaid.
The copy excluded the concurrent TASK-108 font work. The command exited 0.

```text
$ VITEST_MAX_WORKERS=3 npm run check
Test Files  122 passed (122)
     Tests  1381 passed (1381)
```
