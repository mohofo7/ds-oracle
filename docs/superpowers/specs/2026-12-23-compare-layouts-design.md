# Compare layouts: design

Date: 2026-12-23. The owner picked this feature ("get three layouts for one request and keep the best") and asked not to
be waited for. The details are Claude's calls, for review in the pull request.

## Approaches

| Way | Trade-off |
|---|---|
| **Three drafts, repair only the picked one (picked)** | Two extra first drafts. A draft may have problems, or not render at all, while you compare. |
| Three full turns | Every option is clean, at three times the calls: up to 21 per request. |
| One plan, three generator calls | Saves two short planner calls, but the drafts share components and differ less. |

## Decisions

- Each draft gets a fixed layout direction in both prompts. Asking the same thing three times gives near copies.
- Drafts appear side by side as scaled desktop pages, in place of the code and preview columns.
- Drafts are saved as versions when they arrive, so a reload before the choice loses nothing. Comparison itself isn't restored.
- Revisions now always allow the library components the current code uses, not only the planned ones. Another draft
  restored from the history has a different plan, and the model would otherwise have to drop its components.
