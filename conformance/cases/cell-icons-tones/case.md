# cell-icons-tones

**Pins (wave 1 §2, 3.0.23):** a listing column's icons BY VALUE (`@IconFor(value, icon, tone,
label)` → `GridColumn.icons`: value → `{icon, tone, label}`, blank tone/label absent) and its cell
tones BY RULE (`@ToneWhen(expr, tone)` on the field → `GridColumn.toneWhen`, in declaration order),
and the listing's ROW tone rules (`@ToneWhen` on the row class → `Crudl.rowToneWhen`). The rules
are evaluated in the browser over the row (`row.amount < 0`); what each renderer makes of them is
pinned by `conformance/client/tone-rules.json`. .NET `[IconFor]`/`[ToneWhen]`, Python
`IconFor(...)`/`ToneWhen(...)` markers + `@tone_when(...)` on the row class, TypeScript
`@iconFor`/`@toneWhen`.
