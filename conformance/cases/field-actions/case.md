# field-actions

**Pins:** a field's own actions (`@FieldAction`; .NET `[FieldAction]`, Python `FieldAction()`): the
field carries its buttons as `fieldActions` (`actionId` = `fieldaction-<field>-<method>`, the label —
the method's name humanized when none is given — and the icon), and the view advertises those ids.

Worth pinning because a renderer draws the buttons from the field alone, and the browser only sends
an action the component advertises: a port that forgot either would show dead buttons, or none.
