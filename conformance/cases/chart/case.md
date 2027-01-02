# chart

Pins a `Chart` with an action: `chartData` (labels and datasets, numbers as numbers) and `actionId`, which runs when a
point, a bar or a slice is pressed and is told `_label`, `_dataset`, `_index` and `_value`. A chart with no action sends
no `actionId`, and one with no options no `chartOptions`.
