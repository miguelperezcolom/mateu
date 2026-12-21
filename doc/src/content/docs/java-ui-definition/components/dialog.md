---
title: "Dialog"
---

A modal overlay panel. Can contain any component as its header, body, and footer.

## Basic usage

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
Dialog.builder()
    .headerTitle("Information")
    .content(new Text("This action cannot be undone."))
    .closeButtonOnHeader(true)
    .build()
```

## Properties

| Property | Type | Default | Description |
|---|---|---|---|
| `headerTitle` | String | — | Text shown in the dialog header bar |
| `header` | `Component` | — | Custom header component (replaces `headerTitle`) |
| `content` | `Component` | — | Main body content |
| `footer` | `Component` | — | Footer content (typically buttons) |
| `noPadding` | boolean | false | Removes the default content padding |
| `modeless` | boolean | false | Allows interaction with the page behind the dialog |
| `top` | String | — | CSS top position (for positioned dialogs) |
| `left` | String | — | CSS left position |
| `draggable` | boolean | false | Lets users drag the dialog |
| `width` | String | — | CSS width |
| `height` | String | — | CSS height |
| `resizable` | boolean | false | Lets users resize the dialog |
| `closeButtonOnHeader` | boolean | false | Adds an × close button to the header |
| `bind` | String | — | Binds the dialog to a field of the page (or of the level whose action opened it): *Apply* writes what the dialog holds back into the page's state, *Cancel* discards it; nothing is saved until the page's Save. See [Deep nesting](/ux-patterns/deep-nesting/#a-dialog-that-edits-the-record-dialogbind) (`@Experimental`) |
| `style` | String | — | Inline CSS |
| `cssClasses` | String | — | CSS class names |

`top`, `left`, `draggable` and `resizable` work on the Vaadin, Primer, SLDS and UI5 renderers; Redwood centres every
dialog and cannot move or resize it yet.

## Dialog with form

```java
Dialog.builder()
    .headerTitle("Edit user")
    .content(FormLayout.builder()
        .content(List.of(
            FormField.builder().id("name").label("Name").dataType(FieldDataType.string).build(),
            FormField.builder().id("email").label("Email").dataType(FieldDataType.string).build()
        ))
        .build())
    .footer(new HorizontalLayout(
        Button.builder().label("Save").actionId("save_user").build(),
        Button.builder().label("Cancel").actionId("cancel").build()
    ))
    .closeButtonOnHeader(true)
    .width("500px")
    .build()
```

## Draggable dialog

```java
Dialog.builder()
    .headerTitle("Floating panel")
    .content(new Text("Drag me around"))
    .draggable(true)
    .top("100px")
    .left("200px")
    .build()
```

## Resizable dialog

```java
Dialog.builder()
    .headerTitle("Resizable")
    .content(detailContent)
    .resizable(true)
    .width("600px")
    .height("400px")
    .build()
```

## Tip

For simple yes/no confirmations use [ConfirmDialog](/java-ui-definition/components/confirm-dialog/) instead, which wires the confirm/cancel buttons automatically.

**See it live in the Explorer:** [Dialogs and confirmations](https://explorer.mateu.io/behaviour/overlays/dialogs) · [Dialog & ConfirmDialog](https://explorer.mateu.io/components/overlays/dialog)
