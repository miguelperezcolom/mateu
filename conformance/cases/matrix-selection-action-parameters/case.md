# matrix-selection-action-parameters

**Pins:** a selection action that declares parameters: one method serves several entries of the bar
(High season, Low season, grouped in a "Season" menu), and each entry sends its own parameters with
the `_selection` (Java `MatrixSelection.parameter`, .NET `MatrixSelection.Parameter`, Python
`MatrixSelection.parameter`, TypeScript `MatrixSelection.parameter`): "Season high: 3 days".

The entries themselves (their `parameters`, `group` and `confirmation`) are pinned by
`matrix-selection`.
