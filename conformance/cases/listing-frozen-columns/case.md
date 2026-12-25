# listing-frozen-columns

**Pins:** `@Frozen` on a REFLECTED listing row's fields (3.4) — .NET `[Frozen]` /
`[Frozen(FrozenEdge.End)]`, Python `Frozen()` / `Frozen(FrozenEdge.END)`, TypeScript `@frozen()` /
`@frozen("end")`. A start-frozen column carries `frozen: true`, an end-frozen one `frozenToEnd:
true`, and both are MOVED to their edge: the row declares `ref, customer (frozen), city, total
(frozen to the end), status`, and the columns come out `customer, ref, city, status, total` — the
start-frozen columns first, then the others, then the end-frozen ones, each group in declaration
order. Every grid freezes from its edges; a frozen column left in the middle of a row would overlap
its neighbours.

A row's trailing action columns (`ColumnAction` / `ColumnActionGroup`, frozen to the end by their
own rule in Java) are not part of this case: the ports have no reflected action columns.
