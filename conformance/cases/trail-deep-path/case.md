# trail-deep-path

Pins the TRAIL (navigation in depth, phase 2): a definition-only page five levels down a nested
route table served from this case's own `specs/ui/`, loaded at
`/trail/customers/acme/orders/1234/lines/3`.

The answer's view fragment carries, next to the `route` scope (`_routeParams`), `_trail`: one entry
per level, outermost first, `{route, label, kind}`:

- `route` is the level's concrete, mount-relative path;
- `label` comes only from cheap sources — the route's `title:`, else its layout's `title:` — when it
  is literal text or reads only the `route` scope (`Order ${route.orderId}`). The customer level's
  title reads `${data.customer.name}`, which a deep link does not load: it has NO label (the client
  names it from what the user saw, else its id). The orders level has no title at all: a collection
  is named by its segment (`Orders`);
- `kind` is the route's `kind:` (the lines level declares `record`), else inferred — a route ending
  in a `:param` is a record, any other a collection;
- the route's own `title:` wins over its layout's (`Line 3 of 1234`, not the layout's `Line 3`).
