# Fix an existing screen: design

Date: 2026-12-23. The owner picked this feature from the brainstorm ("Paste TSX you already have, see what breaks the
design system, and get a repaired version"). The details below are Claude's calls, for review in the pull request.

## Approaches

| Way | Trade-off |
|---|---|
| **Rewrite through the full pipeline (picked)** | The planner reads the code and picks components, so it also handles screens built with other libraries or plain HTML. Costs as much as a new request. |
| Send only the found problems to the repair step | Cheaper, but the repair step may import only planned components, and a pasted screen has no plan. |
| A separate page for fixing | A second copy of the editor, preview and history for one extra button. |

## Decisions

- Pasting into the Code panel is the entry point: it already checks and renders. Code without a plan switches the chat
  form to "Fix this screen", with an optional instruction. "New" goes back to starting from nothing.
- The code is quoted in the planner and generator prompts as data, not instructions. Repairs work on the rewritten file
  and do not resend the original.
- Components the file already imports are added to the plan if the planner leaves them out, so they stay allowed.
- Generated files stand alone (no props, no app modules). Those places get sample data and a comment naming the original.
- The original is saved as v1. A call that fails, here or in any later turn, puts the last complete code back.
- At most 30,000 characters: the generator's output limit is 16,000 tokens, thinking included.
