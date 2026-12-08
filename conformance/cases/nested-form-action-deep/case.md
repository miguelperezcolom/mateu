# nested-form-action-deep

An action declared on a level two tabs deep (design/backoffice-components.md A6): the id carries the
path of nested forms (`nested-form-action-conditions-prices-applyRate`); the server walks
`conditions` › `prices` and runs `applyRate` on that level, hydrated from the flattened state
(`conditions-prices-season`), reading its own grid's selection by the grid's own name
(`getSelectedRows("rates", …)` → `conditions-prices-rates_selected_items`).

Same fixture as `nested-tab-keys`.
