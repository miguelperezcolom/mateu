# status-field

**Pins (3.5):** a READ-ONLY `@Status` field reads as its badge. Its `dataType` is `status` and it
carries `tones` (value → success | warning | danger | info | neutral): for an enum, every constant,
in its mapping's tone or else in `defaultStatus`'s (`NONE` → `neutral`). The value in the state stays
the raw constant (`SHIPPED`), and the options still give its label. The same annotation on an
EDITABLE field changes nothing: that field stays the select it was, with no `tones`.
