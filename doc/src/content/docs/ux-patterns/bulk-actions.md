---
title: Bulk actions
description: Select rows on a listing and run one action over the whole selection — approve, assign, export.
---

**Status:** ✅ Implemented

## Intent

Operate on **many records at once** from a listing — approve 50 invoices, deactivate a batch of
products, assign a set of tickets — without visiting each detail view. The listing offers row
selection (checkbox column with select-all) and toolbar buttons that act on the selection.

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Annotate a method of your `AutoCrud` (or any `Crud`) with `@ListToolbarButton`. It renders as a
toolbar button over the listing, and a `List<Row>` parameter receives the **typed selection**:

```java
@UI("/invoices")
public class InvoicesCrud extends AutoCrud<Invoice> {

    @Override
    public CrudStore<Invoice> store() { return store; }

    @ListToolbarButton
    @Label("Aprobar seleccionadas")
    public Message approve(List<Invoice> selection, HttpRequest httpRequest) {
        selection.forEach(invoice -> service.approve(invoice.id()));
        return new Message(selection.size() + " facturas aprobadas");
    }
}
```

- The selection column is enabled by default on every crud listing (opt out by overriding
  `selectionEnabled()` to `false`).
- The frontend keeps the selected rows in the component state (`crud_selected_items`); the
  framework hydrates them **typed** into any `List<Row>` parameter of the method.
- **The selection is posted by the browser.** On an `AutoCrud` / `FilteredAutoCrud` the server reads
  each selected row again from the store by its id (`CrudStore.findById`, one call per row) before
  it re-checks `enabledWhen` and before it calls the method: the method gets the stored rows, as the
  caller may read them, a row the store does not have (or whose id it rejects) is left out, a row
  named twice counts once, and more than 10 000 selected rows are refused. If the store fails, the
  action does not run. A hand-written `Listing`, a
  `Crud` over an adapter and a store whose `findById` throws `UnsupportedOperationException` have
  nothing to ask: there the rows are as posted, so use only their ids and load what you act on.
  The other backends do the same for a crud, through its own lookup: .NET `Crud<T>.Get(id)` (a
  `Get` that throws `NotSupportedException` / `NotImplementedException` keeps the posted rows),
  Python `Crud.get(id)` (one that raises `NotImplementedError` keeps them) and TypeScript's
  `get(id)`; a plain listing keeps the posted rows in all of them.
- By default the button **requires a selection**: clicking it with nothing selected shows a
  notice instead of calling the server. Opt out with
  `@ListToolbarButton(rowsSelectedRequired = false)` for toolbar actions that don't need rows.
- `@ListToolbarButton(confirmationRequired = true)` asks for confirmation first — combine both
  for destructive bulk operations. See [Making it look and read
  dangerous](#making-it-look-and-read-dangerous) for saying *what* is being confirmed.
- The button label follows the usual rules: `@Label` (translated) or the humanized method name.
- Return value semantics are the standard action ones: a `Message` toasts, a `PageBanner` shows a
  banner, `void`/`null` simply re-runs the search so the listing reflects the changes.

## Making it look and read dangerous

A bulk action runs over N records at once, so it is the one that most needs to look destructive and
to say what the user is about to confirm. Three annotations on the same method, each with one job:

| Annotation | Says |
|---|---|
| `@ListToolbarButton` | **where** the button goes (a crud has two toolbars — this one and the detail view's `@ViewToolbarButton`) |
| `@Toolbar` | **how it looks** — `buttonStyle`, `buttonColor`, `buttonSize`, `order` |
| `@Action` | **how it behaves** — the confirmation texts, `timeoutMillis`, `sse`, `background`, `idempotent`… |

This is the same composition a detail-view method already uses, so nothing is duplicated:

```java
@ListToolbarButton(confirmationRequired = true)
@Toolbar(buttonStyle = ButtonStyle.secondary, buttonColor = ButtonColor.error, order = 10)
@Action(confirmationTitle = "Cancel processes",
        confirmationMessage = "Cancelling stops every selected process. This cannot be undone.",
        confirmationText = "Cancel them",
        confirmationDenialText = "Keep running")
@Label("Cancel")
public Message cancel(List<ProcessRow> selection) {
    selection.forEach(process -> service.cancel(process.id()));
    return new Message(selection.size() + " cancelled");
}
```

Notes:

- Each confirmation text falls back **on its own**, so declaring only `confirmationMessage` keeps
  the framework's title and buttons instead of blanking them.
- The flags are **merged, not overridden**: `@Action.rowsSelectedRequired` defaults to `false` while
  `@ListToolbarButton` defaults it to `true`, so adding an `@Action` for its texts never disarms the
  selection guard.
- `@Action.id()` is ignored here — the dispatch id belongs to the placement
  (`action-on-row-<method>`).
- Without `@Toolbar` the button keeps the renderer's default look, and without `@Action` the
  confirmation is worded by Mateu (below).
- `@Toolbar(order = N)` fixes the button sequence, which reflection alone does not guarantee.

The same three annotations work on a capability `Listing` and on `@ViewToolbarButton` methods of the
detail view.

### What an undeclared confirmation says

| Part | Text |
|---|---|
| Title and confirm button | the action's own label ("Check in"), else "Delete" for the crud's delete |
| Message, one record | "This applies to “BK-7 · Ann Lee”." — a delete: "“BK-7 · Ann Lee” will be deleted. This cannot be undone." |
| Message, several records | "This applies to 3 records." — a delete: "3 records will be deleted. This cannot be undone." |
| Message, no record known | "Do you want to continue?" |
| The other button | "Cancel" ("Go back" when the title, the confirm button or the message speaks of cancelling, as in "Cancel booking") |

The record is the clicked row, the only selected one, or the one whose page it is. A row is called by
its identifier column, else by its first column; when that is only a key or a number, the next text
column follows. A delete, or a button with `color = ERROR`, paints its confirm button as destructive,
and the focus starts on the safe one. The words follow the app's language (English, Spanish, French,
German, Portuguese and Italian). Nothing changes on the wire: every renderer words it the same way
(`conformance/client/confirmation-texts.json`).

## Built-in bulk delete

Every crud listing already ships a bulk **Delete** (selection + confirmation) wired to
`CrudStore.deleteAllById(List<IdType>)` — no code needed.

## Other servers

Same wire contract from .NET and Python, knobs included. The three jobs map the same way: the
placement attribute says where the button goes, `[Toolbar]` / `@toolbar` how it looks
(`ButtonStyle`, `ButtonColor`, `ButtonSize`, `Order`, `SeparatorBefore` — Python `button_style`,
`button_color`, `button_size`, `order`, `separator_before`), and `[ActionOptions]` /
`@action_options` how it behaves (the four confirmation texts, `TimeoutMillis`, `Sse`,
`Background`…). The flags merge as in Java: the placement's `confirmationRequired` and
`rowsSelectedRequired` are never switched off by the other two.

```csharp
public class InvoicesCrud : Crud<Invoice>
{
    // … Fetch / Get / Save as in any Crud …

    [ListToolbarButton]
    [Label("Approve selected")]
    public Message Approve(List<Invoice> selection) =>
        new Message($"{selection.Count} approved");

    [ListToolbarButton(confirmationRequired: true)]
    [Toolbar(ButtonStyle = "secondary", ButtonColor = "error", Order = 10)]
    [ActionOptions(ConfirmationTitle = "Cancel invoices",
        ConfirmationMessage = "Cancelling voids every selected invoice. This cannot be undone.",
        ConfirmationText = "Cancel them", ConfirmationDenialText = "Keep them")]
    [Label("Cancel")]
    public Message Cancel(List<Invoice> selection) =>
        new Message($"{selection.Count} cancelled");
}
```

```python
class InvoicesCrud(Crud[Invoice]):
    # … fetch / get / save as in any Crud …

    @list_toolbar_button("Approve selected")
    def approve(self, selection: list[Invoice]):
        return Message(f"{len(selection)} approved")

    @list_toolbar_button("Cancel", confirmation_required=True)
    @toolbar(button_style="secondary", button_color="error", order=10)
    @action_options(
        confirmation_title="Cancel invoices",
        confirmation_message="Cancelling voids every selected invoice. This cannot be undone.",
        confirmation_text="Cancel them",
        confirmation_denial_text="Keep them",
    )
    def cancel(self, selection: list[Invoice]):
        return Message(f"{len(selection)} cancelled")
```

On a plain listing (no interaction capability) the button is reached by the method's own name, as
in Java, and the page header shows it beside the title; on a crud it is `action-on-row-<method>`.

## Principles served

- **Workflow over screens** — the operation happens where the user already is: the listing.
- **Recoverability** — destructive bulk actions can require confirmation.

## Related

- [Filters & Listing](/ux-patterns/filters-and-listing/) — finding the rows to act on
- [Dense header & bulk bar](/ux-patterns/dense-header-and-bulk-bar/) — the same actions in a bar that appears with the selection, on a listing or on a record's grid
- [Task queue](/ux-patterns/task-queue/) — when each item needs individual attention instead

**See it live in the Explorer:** [Bulk actions on selected rows](https://explorer.mateu.io/behaviour/listings/bulk-actions)
