# Domain plugins

Eight reference plugins. Product pages are from the Product and UX spec (p14 to p21). Architecture
pages are from the Architecture spec (p20, p21).

Command IDs below are as the source writes them. The source is inconsistent about the `blanco.`
prefix. Provisional uniform IDs: R-10 in [revisions.md](revisions.md).

Rules common to all eight:

- UI checks give immediate feedback. Pure rules are shared across clients and the server. The
  shared authority runs `validateFinal`. Local writes also validate before confirmation (arch p20).
- Each plugin has a round-trip fixture: open without the plugin, edit a different object, save,
  reinstall the plugin (arch p21).
- Core phone workflows use touch panels. Text, coordinates, connections and reordering have
  hover-free entry points (arch p21).
- Engineering diagrams export from model geometry and text layout, not from thumbnails (arch p21).
- Every case is run on desktop and phone, with a valid path and a violation (A-07, T-05).

## U-01 Organization chart

Product p14, arch p20.

- **Objects:** people, positions, departments and reporting relationships have distinct IDs. A
  position can be vacant. One person can hold several positions. Positions are the tree nodes.
- **Command:** `org.reparent` sets a new manager.
- **Rules:** at most one direct manager per position. No self-reporting, no cycles. Deleting a
  manager requires a successor or moving reports to the root. Moving a subtree preserves child
  position IDs. Collapse is per-user view state.
- **Desktop:** drag to change manager, with a preview of the affected subtree.
- **Phone:** search for the new manager in the position panel. A cross-department move shows both
  managers and asks for confirmation.
- **Acceptance:** move the engineering director under a new manager. Both subordinate teams stay
  under the director. A title edit on a phone survives the desktop move. Concurrent manager
  changes yield one valid tree.

## U-02 Brainstorming and dot voting

Product p15, arch p20.

- **Objects:** themes, stickies, voting rounds, candidates, personal budgets, deadlines, aggregate
  results. A winning idea can become a Kanban task linked to its source.
- **Command:** `workshop.vote` identifies `(round, actor, idea)`.
- **Rules:** the budget belongs to the participant and is shared across devices. The server clock
  sets the deadline. Results freeze per round. The server validates room time, budget and
  transaction ID.
- **Desktop:** the facilitator selects eligible objects and points per member, and closes the
  round from the voting panel.
- **Phone:** members tap ideas to vote or retract. The bottom sheet shows points remaining and
  offers submission.
- **Privacy:** aggregate totals are public. The per-person ledger is private on the server
  (`plugin_private_state`). Anonymous rounds use a system actor and a random `txnId` in public
  commits and activity. Presence must not reveal vote targets.
- **Offline:** ideas can be drafted offline. Confirming votes needs a connection. The solo demo
  offers an explicitly local practice round.
- **Restore:** restoring a version closes an old vote. New votes need a new round (arch p19).
- **Acceptance:** with one point left, simultaneous votes from two devices on one account yield at
  most one vote. Resending adds none. Late joiners see the same remaining time. No votes are added
  after closing.

## U-03 Kanban

Product p16, arch p20. This is the TR-46 reference case.

- **Objects:** board, status columns, within-column order, task ID, assignee, deadline, tags,
  checklist, acceptance text. Board and list views read the same record.
- **Command:** `blanco.kanban.move`, which can expand to `node.place`.
- **Rules:** a card belongs to exactly one column. Exceeding WIP warns by default. A host can make
  it a hard limit, and then the server enforces it even on a directly submitted `node.place`.
  Deleting a column requires a destination for its cards. Filtering preserves the relative order
  of hidden cards.
- **Desktop:** drag between or within columns. An insertion line previews the position. Column
  headers show work in progress.
- **Phone:** "Move to", choose a column, then first or last.
- **Acceptance:** Ian moves TR-46 to In Review while Yuki types "卡片顯示步行時間" with a Chinese
  IME. Both see one card, the new status and the complete text. The phone keyboard stays usable.
  Card counts and the list view update together. Concurrent moves leave one card.

## U-04 Software architecture diagram

Product p17, arch p20.

- **Objects:** services, databases, queues, workers, logical boundaries. Directed edges carry
  protocol, event name and description.
- **Command:** `architecture.connect` identifies compatible endpoints.
- **Rules:** renaming or changing an icon preserves identity. Members can move with a boundary.
  Deleting a service lists affected dependencies and records each endpoint's disposition (delete
  or leave unbound).
- **Desktop:** draw boundaries, drag between service ports.
- **Phone:** search services, inspect inputs and outputs, tap source then target.
- **Acceptance:** move Image Worker to another boundary. Its queue and storage links survive.
  Renaming an event updates diagram and inspector. Reopen and SVG export keep names, legible
  labels and direction.

## U-05 Swimlane flowchart

Product p18, arch p21.

- **Objects:** swimlanes, activities, decisions, end nodes, directed edges, condition labels. An
  activity belongs to at most one lane.
- **Command:** `flow.insertStep` splits one edge into two atomically and keeps the original
  condition on the source side.
- **Rules:** flag decisions with missing labels or unconnected branches. Intentional loops are
  allowed. Moving a step across lanes updates the responsible role.
- **Desktop:** drag steps, draw branches.
- **Phone:** select source, condition and destination.
- **Acceptance:** "No" from "Approved?" returns to revision and a new review. "Yes" leads to
  scheduling and publication. Moving a lane preserves directions, labels, destinations and owners.

## U-06 UML sequence diagram

Product p19, arch p21.

- **Objects:** participants, lifelines, activations, synchronous calls, asynchronous messages,
  returns, event ordering, `alt`, `opt` and `loop` fragments.
- **Command:** `sequence.reorder` moves events or fragment members.
- **Rules:** reordering participants horizontally changes layout only and preserves call
  direction. Moving a message vertically changes event order. A linked return cannot precede its
  call. Moving an event out of a branch shows the impact first.
- **Desktop:** select a message to edit source, target and name.
- **Phone:** add an event, move it up or down, or choose a fragment, all from the event list.
- **Acceptance:** drag DB to the left. `POST /favorites` still runs from App to API. The new and
  existing favourite branches return 201 and 200. Both clients and export agree on order,
  fragments and arrows.

## U-07 Data center and rack layout

Product p20, arch p21.

- **Objects:** room, rack, capacity in U, front or rear face, equipment asset ID, starting U,
  occupied height, depth group, photos, annotations. Plan and elevation show the same placement.
- **Command:** `rack.mount` checks starting and ending U, contiguous free space and front and rear
  conflicts. The room authority validates all affected slots together.
- **Rules:** detect overlaps on a conflicting mounting face and depth group, out-of-bounds
  placements and insufficient contiguous space. Dual-face occupancy is marked explicitly.
  Utilization is unique occupied U over rack capacity.
- **Desktop:** drag equipment into a slot with an occupancy preview.
- **Phone:** find a rack, tap available slots, add equipment, take a photo. Attachments retry.
- **Acceptance:** a 42U rack with 19U used shows about 45%. Two claims on the same conflicting
  slot (the last 2U) yield one accepted placement, and the other returns to Unassigned. Moving a
  rack on the plan does not change equipment slots.

## U-08 Semiconductor fab layout

Product p21, arch p21.

- **Objects:** site, process area, scale and units, equipment footprint, maintenance envelope,
  obstacles, material path, plan version. Geometry uses model dimensions.
- **Command:** `fab.placeEquipment` evaluates hard conflicts and reviewable warnings with model
  units and a versioned rule set.
- **Rules:** hard overlaps are distinct from clearance warnings. The host supplies the rule set,
  units and version. Each alternative is an independent editable copy. Copying a plan remaps
  internal references. Alternatives are compared through source-object identity.
- **Desktop:** drag, rotate, snap to grid, switch layers.
- **Phone:** find equipment, edit coordinates or rotation, attach a site photo, leave a
  location-based comment.
- **Acceptance:** rotate EQ-L07 in Plan B. Affected maintenance envelopes and routes are
  identified. Dimensions stay consistent at a fixed zoom. Plan A keeps its placement. Export
  includes legend, units and plan name.
- The diagram values are demonstration data. The host supplies real equipment data, site rules and
  professional sign-off.

## Table relationship (ER) plugin

Not one of the eight. It is the reference fixture for the plugin contract (product p11, arch p10).

- Rows have stable IDs. Edges bind to fields.
- Reorder or rename fields, duplicate two tables, connect fields on a phone with two taps.
- Used for the extension acceptance test and A-06.
