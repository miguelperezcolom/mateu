# multiline-field

Pins the Multiline marker on an editable string (Java `@Multiline`, .NET `[Multiline]`, Python
`Multiline()`): the field carries BOTH `multiline: true` and the stereotype `"textarea"`. Before
this case Java set only the flag and kept the stereotype `"regular"` while the ports already
answered `"textarea"`, so the same declaration drew a one-line text field on a Java backend and
the line breaks the user typed were lost. A plain-text Multiline field (read-only, wrapping) is
not this case: plain text wins and the stereotype stays `"plainText"`.
