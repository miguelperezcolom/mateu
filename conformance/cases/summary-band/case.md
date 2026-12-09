# summary-band

**Pins (wave 1 §3, 3.0.23):** the SEARCH of a listing whose row class declares `@Summary(by =
"currency")`: the data fragment carries, beside the page, `summary.lines` — one line per distinct
`currency` (case-insensitive order), labelled with the value, each holding one value per
`@Aggregate` column in declaration order: `label` (the column label), `value` (a sum is a decimal, a
count an integer) and `dataType` (`money` for a money column, `integer` for a count or an integral
field, else `number`). The listing returns no band itself, so the server computes it from the rows
it returned (an AutoCrud computes it over the whole filtered set through `CrudStore.summaries`).
The band is data, not metadata: it is recomputed with every search, so it follows the filters.
