# tones

**Pins:** `ToneSupplier` — the page gives a tone to a key figure by its field's name (`KPIDto.tone`) and
to a tab by its key, then by its label (`TabDto.tone`); no tone (or `NONE`) sends
nothing. .NET `IToneSupplier` (the figure goes by its property's name, `Pending`), Python
`ToneSupplier.tone_of`, TypeScript `toneOf`.
