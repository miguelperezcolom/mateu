# deferred-yaml-page

**Pins:** a definition page with a part that loads after it (`load:`) is served inside a
`ServerSide` component, which holds the state the part fills — even with no actions, triggers,
`pageType` or route state of its own. `bare.json` (`also.bare` in `request.json`) is the same page
without the `load`: served bare, as ever. `partial.json` has the `load` in a partial it names.
