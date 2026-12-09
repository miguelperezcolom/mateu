# field-action-run

**Pins:** running a field's action: the method is told the field (`_fieldId`), the value the browser
held (`_value`), the language on screen (`_language`) and the origin's trigger (`click`), and its
answer (a message here) travels like any action's.

Worth pinning because each server builds the event from the request on its own: a port reading
another parameter name, or not passing the origin, would hand the method a different event.
