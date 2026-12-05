# collection-detail-tree

**Pins:** the `CollectionDetail` archetype over a HIERARCHICAL dataset: as soon as any row has
children (`childrenOf` / `ChildrenOf` / `children_of`) the same listing is drawn in its `tree`
layout and every row carries `children` (empty for a leaf); a node that is not `selectable` carries
`viewable: false` (the normaliser drops a `false`, so the golden shows it by its absence on the
leaves only — each server's own tests assert it); the title counts every node ("7 items"); a
caption on a NESTED node alone still adds the caption column.
