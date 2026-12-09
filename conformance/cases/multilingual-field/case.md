# multilingual-field

**Pins:** a multilingual field (`@Multilingual`; .NET `[Multilingual]`, Python `Multilingual()`): a
map from language to text, sent with the stereotype `multilingual` and the attributes `languages`
(a comma list, the main one first), `multiline`, `autoTranslate` and `translatable` (only when
declared), and with `@NotEmpty` a required condition on the MAIN language's text — not on the map.
With no `TextTranslator` registered (as here) there is no `translateActionId` and nothing to
advertise.

Worth pinning because a renderer draws the language switch from the attributes alone, and a port
that required the map instead of its main language would accept a description written only in
another language.
