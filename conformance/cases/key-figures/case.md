# key-figures

**Pins:** the key figures of a page's header (`@KPI`) travel as plain values with their type
(`KPIDto.dataType`): a date as ISO text (`date`), an amount declared money (`money`),
so the client writes them in the UI's locale. A figure of any other type is its text, with no
`dataType`.
