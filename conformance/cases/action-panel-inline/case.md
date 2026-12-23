# action-panel-inline

Pins the INLINE action panel on the wire: an `ActionPanel` with `inline: true` — the link cloud a
record page draws in its body instead of behind a trigger. The fixture asks for 4 columns, a heading
("Related"), the show-all toggle, and two categories exercising every item variant: a count (which
implies `populated`), an empty item, an explicitly populated one and a disabled one with parameters.

What the servers must agree on:

- `inline: true` and `columns` travel (an overlay panel sends neither: absent == default);
- the label is kept as the heading and NOT given the trigger's default label (an inline panel
  without a label sends none);
- the `shortcut` is dropped: inline, there is nothing to open;
- `maxPerCategory` is defaulted to 10 and a count implies `populated`, as for the overlay panel.

All four backends declare it through their component-tree idiom (Java `ActionPanel.builder()`, .NET
`new ActionPanel { Inline = true }`, Python `fluent.ActionPanel(inline=True)`, TypeScript
`new ActionPanel({ inline: true })` — new in that port with this case).
