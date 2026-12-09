# matrix-selection-action

**Pins:** a selection action over a month × day strip: the request carries the selected cells as the
`_selection` parameter (`[{rowId, columnIds}]`, what every renderer sends) and the server reads them
back as DATES (Java `MatrixSelection.dates`, .NET `MatrixSelection.Dates`, Python
`MatrixSelection.dates`, TypeScript `MatrixSelection.dates`): "Stop sell: 5 days, 2026-05-10 to
2026-05-14".
