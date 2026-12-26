# matrix-layers-window

**Pins:** paging a matrix grid's date window: » runs the grid's `windowActionId` with
`_direction: "next"` and the grid's `windowStart` as `_windowStart`; the server reads them with
Java `MatrixWindow.step` / `MatrixWindow.start` (.NET `MatrixWindow.Step` / `Start`, Python
`MatrixWindow.step` / `start`, TypeScript `MatrixWindow.step` / `start`): "Window 1 from 2026-05-11".
A real page answers with itself, drawn for the new window (the ordinary refresh).
