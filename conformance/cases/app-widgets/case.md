# app-widgets

Pins an `@App` class's header widgets declared as fields (Java `@Widget`, .NET `[Widget]` on a
property, Python `Widget()` marker) — components in the `widgets` slot of the app shell — and the
shell's presentation declared on the class: logo, favicon, a closed drawer, the shell's style and
CSS classes (Java `@Logo`/`@FavIcon`/`@DrawerClosed`/`@Style`/`@CssClasses`, .NET
`[Logo]`/`[FavIcon]`/`[DrawerClosed]`/`[Style]`/`[CssClasses]`, Python
`@logo`/`@favicon`/`@drawer_closed`/`@style`/`@css_classes`).
