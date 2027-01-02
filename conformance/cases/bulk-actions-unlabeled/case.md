# bulk-actions-unlabeled

**Pins the label of an UNLABELLED bulk button on a plain listing** (no interaction capability): the
method name as words — `markRead` → "Mark read" —, in the listing's toolbar and in the page header's,
like a CRUD's and a bridged listing's (`FieldMetadataExtractor.getLabel`). The action id stays the
method's name. A bulk button needs checked rows, so the listing has the boxes
(`rowsSelectionEnabled: true`) without declaring them.
