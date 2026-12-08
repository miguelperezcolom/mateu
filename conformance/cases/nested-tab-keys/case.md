# nested-tab-keys

A record page on the URL of a tab PATH (`/conformance/nested/hotel/42/conditions/prices`): the tab
keys are a suffix of the record level, outermost first (design/backoffice-components.md A4).

What it pins (Java's `FormLayoutBuilder.routedTabKey` + `TabPaths`, .NET and Python the same rule):

- the record route tolerates any number of trailing tab keys and keeps its path parameter;
- EVERY strip on the way is open: the outer `conditions` and the inner `prices` (the inner strip's
  key counts only after the key of the tab holding it — `conformance/client/tab-paths.json`);
- the level's fields are named by their path with single dashes (`conditions-prices-season`), as the
  flattened state carries them, and the level's own action bar is advertised under that path
  (`nested-form-action-conditions-prices-applyRate`).

Fixture `NtHotel` › `NtConditions` (tabs Prices/Offers) › `NtPrices` (a field, a grid of `NtRate`,
`@Toolbar applyRate`), bound to `/conformance/nested/hotel/:id`.
