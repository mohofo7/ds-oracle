# Generation eval, mantine

| Chat provider | Guidelines | Queries | First-pass success | Final success | Avg retries | Component recall | Precision | UX lint (first → final) | Review findings (final) | Unknown imports | Failed | Tokens / query | s / query |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `anthropic:claude-sonnet-5-5` | builtin | 20 | 25% | 100% | 1.60 | 0.90 | 0.21 | 0.1 → 0.1 | 0.1 | 0 | 0 | 68323 | 80.6 |

### `anthropic:claude-sonnet-5-5` · builtin

| Query | Recall | Problems per attempt | Missing | Final problems |
|---|---:|---|---|---|
| settings-danger-zone | 0.75 | 2 → 0 | card |  |
| login | 0.80 | 1 → 0 | card |  |
| pricing | 1.00 | 0 |  |  |
| users-table | 1.00 | 2 → 2 → 0 |  |  |
| notification-prefs | 0.67 | 1 → 1 → 0 | card |  |
| faq | 1.00 | 0 |  |  |
| dashboard-kpis | 1.00 | 1 → 2 → 0 |  |  |
| command-palette | 1.00 | 2 → 1 → 0 |  |  |
| otp | 0.67 | 1 → 0 | card |  |
| booking | 0.75 | 1 → 3 → 1 → 1 | popover | ux: ux-confirm-destructive |
| file-upload | 1.00 | 1 → 1 → 1 → 0 |  |  |
| empty-inbox | 1.00 | 1 → 1 → 0 |  |  |
| chat | 1.00 | 3 → 3 → 5 → 0 |  |  |
| app-shell | 1.00 | 5 → 1 → 0 |  |  |
| product-filters | 1.00 | 1 → 1 → 0 |  |  |
| loading-profile | 1.00 | 0 |  |  |
| editor-toolbar | 0.33 | 1 → 0 | action-icon, segmented-control |  |
| shipping-form | 1.00 | 2 → 0 |  |  |
| save-toast | 1.00 | 1 → 0 |  |  |
| project-tabs | 1.00 | 1 → 1 → 1 → 0 |  |  |
