---
title: "Audit / Change History"
description: "Add a change-history button to any page by implementing the Auditable interface."
---

If a ViewModel implements `Auditable`, the framework automatically adds a "History" button to the page toolbar. Clicking it opens a modal with a paginated, filterable listing of changes supplied by the `history()` method.

---

## The interface

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
public interface Auditable {

    ListingData<AuditEntry> history(
            String searchText,
            AuditFilters filters,
            Pageable pageable,
            HttpRequest httpRequest);
}
```

The framework calls `history()` when the user searches or pages through the modal listing, passing the current search text, filters, and pagination state.

---

## Provided types

### `AuditFilters`

The filter form shown above the history listing. All fields are optional.

```java
public record AuditFilters(
        LocalDate dateFrom,
        LocalDate dateTo,
        String action,
        String field,
        String value
) {}
```

| Field | Description |
|---|---|
| `dateFrom` | Show entries on or after this date |
| `dateTo` | Show entries on or before this date |
| `action` | Filter by action label (e.g. `"APPROVE"`, `"DELETE"`, `"SEND"`) |
| `field` | Filter by the name of the changed field |
| `value` | Filter by old or new value |

### `AuditEntry`

The row type rendered in the history listing.

```java
public record AuditEntry(
        LocalDateTime when,
        String who,
        String action,
        String field,
        String oldValue,
        String newValue
) {}
```

| Field | Description |
|---|---|
| `when` | Timestamp of the change |
| `who` | User or system actor that made the change |
| `action` | Free-form action label — can be `"UPDATE"`, `"APPROVE"`, `"ARCHIVE"`, or any domain-specific string |
| `field` | Name of the changed field (empty for record-level actions) |
| `oldValue` | Value before the change |
| `newValue` | Value after the change |

---

## Example

```java
@UI("/customers/:id")
@Service
@Scope("prototype")
public class CustomerForm implements Auditable {

    String id;
    String name;
    String email;

    final AuditService auditService;

    @Override
    public ListingData<AuditEntry> history(
            String searchText,
            AuditFilters filters,
            Pageable pageable,
            HttpRequest httpRequest) {

        return auditService.findByEntity("Customer", id, searchText, filters, pageable);
    }

    @Toolbar
    Object save() { /* persist */ }
}
```

`auditService.findByEntity(...)` is your own service — Mateu only defines the contract. The service queries whatever audit store you use (a dedicated audit table, an event store, an external system, etc.) and maps the results to `AuditEntry`.

---

## Fields the reader may not see

An entry about a field the user may not see (`@EyesOnly` on it, or `eyesOnly:` / `access:` in the view's YAML layout) is
left out of the history: its old and new values, who changed it and when. It counts in no page, group or total, and
searching or filtering does not find it. A field the user may see but not change (`@ReadOnlyUnless`) stays.
The four backends do the same.

Mateu knows what an entry is about by its `field`. Write one of these:

- the field's name (`salary`);
- its label (`Yearly salary`), the one its class gives it, in any language of your translation files or, in Java, of your `messages` bundles.
  A label written only in a YAML layout is not recognised;
- for a field inside another object or a list, the path: `address.street`, `lines[2].price`, `/lines/2/price`. The position in the
  list and what comes before the first name (`$.`, the class's name) make no difference.

Neither do case, spaces or punctuation: `orderId`, `order_id` and `Order id` are the same field. If the user may not see `order`
but may see `orderId`, `order-id` is shown. If a text can be both a field they may see and one they may not, the entry is left out,
unless it is exactly the name or the label of the one they may see.

:::caution[Any other text is shown]
If `field` says something else (`"P-1 price"`, `"Salary raised"`), Mateu cannot tell which field it is and shows the entry
to everyone who can open the history. Filter those entries yourself in `history()`, by the roles of the user who asks. Do the same for
what you write in `action`, and for labels that only your own translator knows in other languages. In TypeScript that is every
translated label: only the user's own language is recognised.
:::

- **Which fields count:** those of the audited view and of the records it shows. In TypeScript, a `Listing` says only its row class, so
  a field that only its detail, editor or creation form has is not recognised: filter its entries yourself.
- **If you page the trail yourself:** for a user with a field they may not see, Mateu asks for the trail from the start, 500 entries
  at a time, and pages what is left. If your code answers fewer at a time, it goes on in pages of that size. It reads up to 10,000 entries
  or 200 calls to `history()`, whichever comes first. If there are more, that user gets the ones among those read, and the log says up
  to which entry; it also says so if fewer entries came than your total says. For everyone else `history()` is asked for one page, as before.

---

## `action` field conventions

Because `action` is a plain `String`, you can use any labels that fit your domain:

| Action string | When to use |
|---|---|
| `CREATE` | Record first created |
| `UPDATE` | One or more fields changed |
| `DELETE` | Record deleted or soft-deleted |
| `APPROVE` / `REJECT` | Workflow state transitions |
| `SEND` / `EXPORT` | Operations with external side effects |
| `LOGIN` / `LOGOUT` | Session-level events (for user audit) |

There is no enforced vocabulary — use what makes sense for each entity.

---

## Related

- [Key interfaces](/reference/key-interfaces/) — full interface reference
