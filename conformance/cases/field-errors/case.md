# field-errors

A rule only the server knows (`request.json`: `actionId: create`): the action answers a message that
names the fields of the form that are wrong — `Message.invalid("email", "…").withFieldError("code", "…")`.

`fieldErrors` is the field → message map, in the order it was written; a renderer says each in its
place, as it does for the form's own rules, until the field is edited or the form is sent again.
`text` is the same messages, one per line, for a client that cannot. A message without field errors
sends no `fieldErrors`.
