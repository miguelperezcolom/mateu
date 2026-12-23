# bar-cells-search

**Pins (3.4):** the SEARCH of the `bar-cells` listing: each row's `Bar` value travels as an object
`{start, length, scale, tone, label}` — numbers in the scale's units, `tone` (success | warning |
danger | info | neutral) and `label` (the text alternative) absent when null, and a zero `start`
absent too (as every zero number on this wire): a renderer reads a missing `start` as 0 and a missing
or non-positive `scale` as 100. `Bar.percent(40)` is `{length: 40, scale: 100}`.
