---
title: Messages
description: Tell the user what happened — with a severity, how long it stays, what they can do about it, and a key so the same message never stacks.
---

**Status:** ✅ Implemented — `Message`; persistence, actions and keys are 🧪 `@Experimental` (3.0)

## Intent

After an action the user needs to know what happened, sometimes act on it ("Undo", "View",
"Retry"), and sometimes find it again later. A message says **what** it is; each renderer decides
**how** to show it on its platform — a toast on the web, a JET notification on Redwood, a snackbar
on the phone, a balloon in IntelliJ.

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Return a `Message` from an action (alone, or in a list with the new state and commands):

```java
@Button
public Message save() {
    var order = orders.save(this);
    return Message.success("Order saved")
            .withAction(MessageAction.open("View", "/orders/" + order.id()))
            .withAction(MessageAction.run("Share", "share", Map.of("id", order.id())))
            .withPersistence(MessagePersistence.inbox)
            .withKey("order-" + order.id());
}
```

| Dimension | Values | Meaning |
|---|---|---|
| `variant` | success, info, warning, error, contrast, primary | The severity |
| `persistence` | `toast`, `sticky`, `inbox` | Goes away on its own · stays until dismissed · a toast that also lands in the [inbox](/ux-patterns/notification-inbox/) |
| `actions` | `MessageAction.run(label, actionId[, parameters])`, `MessageAction.open(label, route)`, `.withStyle(primary/secondary/danger/undo)` | What the user can do; an action runs on the component that ran the action |
| `key` | any string | A message with the same key replaces the one on screen (and the inbox entry) instead of stacking |
| `position` | topEnd, bottomStretch… | A hint for the web renderers only; the others ignore it |

When what is wrong is a **field of the form**, say which one: `Message.invalid("email", "That email is
already used")`. The field says it in its place and takes the focus — see
[Validation](/java-user-manual/concepts/validation/#custom-validators).
In the other backends: `Message.invalid` and `withFieldError` (TypeScript), `Message.invalid` and `with_field_error`
(Python), `Message::invalid`, `invalid_fields` and `with_field_error` (Rust), `Message.Invalid` and `WithFieldError`
(.NET). A validation error the server itself reports (pydantic's `ValidationError`, .NET's `ValidationException` with
its member names) names the fields too.

An **error is sticky** unless it says otherwise: read in three seconds and gone, the user often
never saw why the save failed. When something the user does next makes it untrue, give both messages
the same key: `Message.error("6.00 still open").withKey("checkout")`, and the payment's
`Message.success("Paid").withKey("checkout")` takes its place. Everything else is a toast. [Undo](/ux-patterns/undo/) is one of the
actions (style `undo`, labelled by the renderer's own "Undo" when unlabelled) — `Message.undoable`
fills both the action and the older `undo*` fields.

An `inbox` message to a signed-in user is also KEPT on the server 🧪 (Mateu's in-memory
`InboxStore`, or yours), so it is still in the bell after a reload and in the user's other tabs
and devices — see [Notification inbox](/ux-patterns/notification-inbox/#inbox-messages-are-kept-on-the-server).
With `@App(osNotifications = true)` it also becomes a notification of the operating system while
the app is not in front.

## Wire

`MessageDto {variant, position, title, text, duration, persistence, actions: [{label, actionId,
parameters, route, style}], key, fieldErrors: {field: message}}` plus the legacy `undoLabel/undoActionId/undoParameters`. Every
backend sends the same.

## Related

- [Notification inbox](/ux-patterns/notification-inbox/) — messages that must survive the moment
- [Long-running jobs](/ux-patterns/long-running-jobs/) — tasks, with their own progress and result
- [Undo](/ux-patterns/undo/)

**See it live in the Explorer:** [Messages & undo](https://explorer.mateu.io/behaviour/actions/messages)
