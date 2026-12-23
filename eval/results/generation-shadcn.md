# Generation eval, shadcn

| Chat provider | Guidelines | Queries | First-pass success | Final success | Avg retries | Component recall | Precision | UX lint (first → final) | Review findings (final) | Unknown imports | Failed | Tokens / query | s / query |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `anthropic:claude-sonnet-5-5` | builtin | 20 | 25% | 95% | 1.15 | 0.85 | 0.48 | 0.0 → 0.0 | 0.2 | 0 | 0 | 52204 | 64.8 |

### `anthropic:claude-sonnet-5-5` · builtin

| Query | Recall | Problems per attempt | Missing | Final problems |
|---|---:|---|---|---|
| settings-danger-zone | 1.00 | 5 → 2 → 0 |  |  |
| login | 0.80 | 1 → 0 | label |  |
| pricing | 1.00 | 0 |  |  |
| users-table | 1.00 | 3 → 0 |  |  |
| notification-prefs | 1.00 | 1 → 0 |  |  |
| faq | 1.00 | 0 |  |  |
| dashboard-kpis | 0.50 | 5 → 0 | chart |  |
| command-palette | 0.67 | 2 → 0 | dialog |  |
| otp | 1.00 | 1 → 0 |  |  |
| booking | 0.80 | 1 → 1 → 0 | select |  |
| file-upload | 1.00 | 2 → 1 → 2 → 0 |  |  |
| empty-inbox | 1.00 | 1 → 0 |  |  |
| chat | 0.60 | 1 → 2 → 1 → 1 | textarea, scroll-area | lint: no-bare-html |
| app-shell | 1.00 | 4 → 0 |  |  |
| product-filters | 0.75 | 1 → 0 | label |  |
| loading-profile | 1.00 | 0 |  |  |
| editor-toolbar | 0.75 | 2 → 1 → 0 | toggle |  |
| shipping-form | 0.60 | 4 → 0 | label, select |  |
| save-toast | 0.50 | 0 | sonner |  |
| project-tabs | 1.00 | 4 → 0 |  |  |
