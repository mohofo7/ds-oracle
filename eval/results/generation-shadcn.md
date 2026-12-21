# Generation eval, shadcn

| Chat provider | Guidelines | Queries | First-pass success | Final success | Avg retries | Component recall | Precision | UX lint (first → final) | Review findings (final) | Unknown imports | Failed | Tokens / query | s / query |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `anthropic:claude-sonnet-5-5` | builtin | 20 | 20% | 85% | 1.40 | 0.88 | 0.40 | 0.0 → 0.0 | 0.1 | 0 | 0 | 61029 | 77.8 |

### `anthropic:claude-sonnet-5-5` · builtin

| Query | Recall | Problems per attempt | Missing | Final problems |
|---|---:|---|---|---|
| settings-danger-zone | 1.00 | 4 → 0 |  |  |
| login | 0.80 | 2 → 0 | label |  |
| pricing | 1.00 | 1 → 1 → 0 |  |  |
| users-table | 1.00 | 11 → 1 → 2 → 0 |  |  |
| notification-prefs | 1.00 | 2 → 0 |  |  |
| faq | 1.00 | 2 → 0 |  |  |
| dashboard-kpis | 1.00 | 6 → 1 → 0 |  |  |
| command-palette | 0.67 | 2 → 0 | dialog |  |
| otp | 1.00 | 1 → 0 |  |  |
| booking | 0.80 | 0 | select |  |
| file-upload | 1.00 | 1 → 2 → 0 |  |  |
| empty-inbox | 1.00 | 0 |  |  |
| chat | 0.60 | 2 → 1 → 1 → 1 | textarea, scroll-area | lint: no-bare-html |
| app-shell | 1.00 | 14 → 3 → 1 → 1 |  | axe: scrollable-region-focusable (serious) |
| product-filters | 0.75 | 2 → 1 → 0 | label |  |
| loading-profile | 1.00 | 0 |  |  |
| editor-toolbar | 0.75 | 1 → 0 | toggle |  |
| shipping-form | 0.80 | 3 → 0 | select |  |
| save-toast | 0.50 | 0 | sonner |  |
| project-tabs | 1.00 | 15 → 13 → 17 → 16 |  | typecheck: TS17008; typecheck: TS1109; typecheck: TS1005; render: compile error |
