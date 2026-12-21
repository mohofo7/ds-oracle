# Generation eval, mantine

| Chat provider | Guidelines | Queries | First-pass success | Final success | Avg retries | Component recall | Precision | UX lint (first → final) | Review findings (final) | Unknown imports | Failed | Tokens / query | s / query |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `anthropic:claude-sonnet-5-5` | builtin | 20 | 25% | 90% | 1.60 | 0.87 | 0.20 | 0.1 → 0.0 | 0.3 | 0 | 0 | 61031 | 69.5 |

### `anthropic:claude-sonnet-5-5` · builtin

| Query | Recall | Problems per attempt | Missing | Final problems |
|---|---:|---|---|---|
| settings-danger-zone | 0.75 | 3 → 2 → 1 → 0 | card |  |
| login | 0.80 | 1 → 0 | card |  |
| pricing | 1.00 | 0 |  |  |
| users-table | 1.00 | 1 → 1 → 1 → 0 |  |  |
| notification-prefs | 1.00 | 1 → 0 |  |  |
| faq | 1.00 | 0 |  |  |
| dashboard-kpis | 1.00 | 3 → 1 → 1 → 1 |  | axe: color-contrast (serious) |
| command-palette | 1.00 | 2 → 0 |  |  |
| otp | 0.67 | 2 → 0 | card |  |
| booking | 0.50 | 1 → 2 → 1 → 0 | select, popover |  |
| file-upload | 0.67 | 1 → 2 → 0 | card |  |
| empty-inbox | 1.00 | 1 → 0 |  |  |
| chat | 1.00 | 5 → 2 → 0 |  |  |
| app-shell | 1.00 | 3 → 1 → 1 → 0 |  |  |
| product-filters | 1.00 | 0 |  |  |
| loading-profile | 1.00 | 1 → 0 |  |  |
| editor-toolbar | 0.33 | 0 | action-icon, segmented-control |  |
| shipping-form | 1.00 | 2 → 0 |  |  |
| save-toast | 1.00 | 2 → 1 → 1 → 0 |  |  |
| project-tabs | 0.67 | 8 → 12 → 10 → 13 | avatar | typecheck: TS17008; typecheck: TS1005; typecheck: TS2339; render: compile error |
