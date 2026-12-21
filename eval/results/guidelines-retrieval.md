# Guideline retrieval eval (recall@3, local:Xenova/all-MiniLM-L6-v2)

| Source | recall@3 | Queries |
|---|---:|---:|
| **carbon** | **0.833** | 12 |
| **govuk** | **0.667** | 10 |
| **primer** | **0.455** | 11 |

| Query | Source | recall@3 | Top pages |
|---|---|---:|---|
| delete-confirm | carbon | 0.00 | common-actions |
| login | carbon | 1.00 | login-pattern |
| signup-form-errors | carbon | 1.00 | forms-pattern, modal, login-pattern |
| users-table | carbon | 1.00 | data-table, pagination |
| empty-state | carbon | 1.00 | empty-states-pattern, button |
| toast | carbon | 1.00 | notification-pattern, notification |
| tabs | carbon | 1.00 | tabs |
| date-input | carbon | 1.00 | date-picker, forms-pattern |
| loading | carbon | 1.00 | loading-pattern, loading |
| radio-choice | carbon | 1.00 | radio-button, forms-pattern, checkbox |
| breadcrumbs | carbon | 1.00 | breadcrumb, global-header |
| accordion-faq | carbon | 0.00 | data-table, form |
| delete-confirm | govuk | 0.00 | button, confirm-an-email-address |
| login | govuk | 0.50 | passwords, password-input |
| signup-form-errors | govuk | 0.67 | validation, error-summary |
| users-table | govuk | 0.50 | pagination |
| toast | govuk | 1.00 | notification-banner |
| tabs | govuk | 1.00 | tabs |
| date-input | govuk | 1.00 | date-input, dates |
| radio-choice | govuk | 1.00 | checkboxes, radios |
| breadcrumbs | govuk | 1.00 | breadcrumbs, navigate-a-service |
| accordion-faq | govuk | 0.00 | question-pages, error-summary |
| delete-confirm | primer | 0.00 | saving |
| login | primer | 0.00 | saving, feature-onboarding |
| signup-form-errors | primer | 0.00 | overview |
| users-table | primer | 1.00 | data-table, pagination |
| empty-state | primer | 0.50 | feature-onboarding, empty-states, selectpanel |
| toast | primer | 0.50 | notification-messaging, saving |
| tabs | primer | 0.50 | tab-panels, tab-nav |
| loading | primer | 0.50 | skeleton-text, loading |
| radio-choice | primer | 1.00 | radio, radio-group, overview |
| breadcrumbs | primer | 1.00 | breadcrumbs |
| accordion-faq | primer | 0.00 | hidden-text-expander, tree-view, truncate |
