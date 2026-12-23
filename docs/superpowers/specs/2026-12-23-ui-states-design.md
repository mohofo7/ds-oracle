# Loading, empty and error states: design

Date: 2026-12-23. The owner picked this feature ("each screen also comes with loading, empty and error versions, with a
switch in the preview") and asked not to be waited for. The details are Claude's calls, for review in the pull request.

## Approaches

| Way | Trade-off |
|---|---|
| **One file with an optional `state` prop (picked)** | One call, shared layout, and the export is usable as it is: the app passes its real status. The file gets longer. |
| One file per state | Simple files, but four times the cost, and the versions drift apart. |
| A preview-only hook that the file imports | Easy to switch, but exported code would depend on something the owner's app doesn't have. |

## Decisions

- Off by default. It makes every request longer, and the measured success rates were taken without it.
- The studio reads the states from the code itself (default export with a `state` prop, state names in the file), so
  hand-written, imported and restored code gets the switch too. Once a design has states, later turns keep asking for them.
- The state components (skeleton, empty state, alert, button) are added to the generator's docs without asking the planner.
- Each state is rendered and checked during a turn. A problem the normal screen also has is reported once.
