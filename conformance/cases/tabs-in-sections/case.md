# tabs-in-sections

Pins how a `@Tab` behaves inside a `@Section`: the tabs group the fields of THEIR section only. The
fixture has a "Customer" section with plain fields and an "Address" section whose two fields sit on
tabs "Home" and "Work"; the wire is two titled section Cards stacked in a VerticalLayout, the first
with a FormLayout, the second with a TabLayout of two Tabs.

Java (`SectionFormRenderer` → `FormLayoutBuilder`) is the reference. It is worth pinning because the
Python port laid the WHOLE form out as tabs as soon as any field carried a `Tab` marker, dropping
every `Section` — the "Customer" fields ended up on a default tab and no section card was drawn.
