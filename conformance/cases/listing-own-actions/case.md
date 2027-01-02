# listing-own-actions

**Pins what a listing with capabilities draws of its own**: its `@Toolbar` method is a button of the listing's
toolbar, run as its list buttons are (`action-on-row-<method>`, .NET `[Toolbar]`, Python `@toolbar`), and its
`@KPI` is a figure in the page header, which takes the title up with it. The actions are mediator protocol in
Java and stay out of the comparison; each backend's own tests pin them.
