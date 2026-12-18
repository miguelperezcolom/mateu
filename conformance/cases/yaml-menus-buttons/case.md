# yaml-menus-buttons

**Pins:** the wire of the YAML menus, button groups and data components Java's mappers reshape, as
a definition-only page serves them (found by the conformance matrix's backend contract diff):

- a `Directory`'s menu as Java's `ContextMenuMapper.buildMenu` writes it: `label`, a `path` (the
  label's camelCase when none is declared), `visible`, a RouteLink's `route`, a Menu's `submenus`, a
  MenuSeparator as `separator` (an option's `hidden`/`icon`/`description` are left out of the case:
  Java's handling of them is being changed separately);
- a `ButtonGroup` in content is a `Button` whose `children` are the group's buttons (button
  metadata); a split group is its primary with `split`; `items` nest groups, an ActionSection's items
  carry its label as `section`, a MenuSeparator sets `separatorBefore` on the next item;
- a button that navigates (a RouteLink `actionable`) is named after its label's camelCase, the way
  Java's `Humanizer.toCamelCase` writes it (`Today's arrivals` → `today'sArrivals`);
- an `AvatarGroup`'s avatars as `Avatar` records; a `Grid`'s columns in `metadata.content`, its page
  as `DataPageDto` (content + totalElements); a `GridColumn`'s implied `dataType`/`stereotype`/
  `autoWidth` and the alignment its data type implies;
- a `FormField` has no `min`/`max` (FormFieldDto has none), carries its `style`/`cssClasses` in its
  metadata too, and a multilingual one its `languages` attribute;
- an `Element`'s `attributes` stay a map even when one of them is called `type`;
- a `Popover`'s default `trigger`; the action steps `Emit` → `DispatchEvent {eventName}` and
  `CloseOverlay` → `CloseModal` (with `{eventName}` when it names one);
- the record switcher's `value` is a string (Java's `RecordSwitcher.value`);
- a `Partial` named by its file path (`specs/ui/shared/note.yaml`), not under `partials/`.
