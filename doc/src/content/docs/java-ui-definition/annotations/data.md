---
title: "Data Annotations"
description: "Annotations for data binding, lookups, value mapping and generated values."
---

---

## @Lookup

**Target:** `FIELD`

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Turns a field into a search-as-you-type lookup. `search` provides the list of matching options for a given query; `label` resolves the human-readable display label for the stored ID value. Setting `bubble` to `true` propagates the selection event to the parent component.

```java
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Lookup {
    Class<? extends LookupOptionsSupplier> search() default LookupOptionsSupplier.class;
    Class<? extends LookupLabelSupplier> label() default LookupLabelSupplier.class;
    boolean bubble() default false;
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `search` | `Class<LookupOptionsSupplier>` | — | Provider that returns matching options for a search term |
| `label` | `Class<LookupLabelSupplier>` | — | Provider that returns the display label for a stored ID |
| `bubble` | `boolean` | `false` | Propagate the selection event to the parent component |

### Example

```java
// The field stores an ID; @Lookup resolves the display label
@Lookup(search = CustomerSearchService.class, label = CustomerLabelService.class)
String customerId;

// CustomerSearchService implements LookupOptionsSupplier
// CustomerLabelService implements LookupLabelSupplier
```

---

## @Composition

**Target:** `FIELD`

Declares a child CRUD collection inside a parent form: child records linked to the parent through a foreign key and managed by a `CompositionCrudStore`.

> **Not rendered yet.** The store-backed child CRUD `@Composition` declares is not implemented: a
> `@Composition` field renders nothing (Mateu logs a warning naming it once). To show and edit child
> records inside the parent form today, use a plain `List<Child>` field — it renders as an editable
> grid whose rows travel in the form's state — or embed the children's own CRUD as an embedded
> orchestrator field.

```java
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Composition {
    Class<? extends Named> targetClass();
    Class<? extends CompositionCrudStore> repositoryClass();
    String foreignKeyField();
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `targetClass` | `Class<Named>` | — | The child entity class |
| `repositoryClass` | `Class<CompositionCrudStore>` | — | Store that manages the child records |
| `foreignKeyField` | `String` | — | Name of the foreign key field on the child entity |

### Example

```java
public class InvoiceForm {
    String invoiceId;

    @Composition(
        targetClass = InvoiceLine.class,
        repositoryClass = InvoiceLineRepository.class,
        foreignKeyField = "invoiceId"
    )
    List<InvoiceLine> lines;
}
```

---

## @MappedValue

**Target:** `FIELD`

Maps one field value to another at display time using a list of `@ValueMapping` from→to pairs. If no mapping matches, `defaultValue` is shown.

```java
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface MappedValue {
    ValueMapping[] mappings();
    String defaultValue();
}
```

### Attributes

| Attribute | Type | Description |
|---|---|---|
| `mappings` | `ValueMapping[]` | Array of from→to substitution rules |
| `defaultValue` | `String` | Value shown when no mapping matches |

### Example

```java
@MappedValue(
    mappings = {
        @ValueMapping(from = "M", to = "Male"),
        @ValueMapping(from = "F", to = "Female"),
        @ValueMapping(from = "X", to = "Non-binary")
    },
    defaultValue = "Unknown"
)
String gender;
```

---

## @ValueMapping

A single mapping entry used inside `@MappedValue`. Substitutes the raw value `from` with the display string `to`.

```java
public @interface ValueMapping {
    String from();
    String to();
}
```

### Attributes

| Attribute | Type | Description |
|---|---|---|
| `from` | `String` | The raw stored value to match |
| `to` | `String` | The display string to substitute |

---

## @GeneratedValue

**Target:** `FIELD`

Automatically fills the field with a generated value using the provided `ValueGenerator` implementation when a new record is created.

```java
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface GeneratedValue {
    Class<? extends ValueGenerator> value();
}
```

### Attributes

| Attribute | Type | Description |
|---|---|---|
| `value` | `Class<ValueGenerator>` | The generator implementation to use |

### Example

```java
public class OrderForm {
    @PrimaryKey
    @GeneratedValue(UuidGenerator.class)
    String orderId;

    String customer;
}
```

Custom generator:

```java
public class InvoiceNumberGenerator implements ValueGenerator {
    @Override
    public Object generate() {
        return "INV-" + System.currentTimeMillis();
    }
}
```

---

## @Subresource

**Target:** `FIELD`

Embeds a list that belongs to the record: the messages of a booking, the services of an order. The
list loads its own rows, pages and filters on its own, and sits in one of the record's tabs with the
record as its context. Its attributes (`tab`, `order`, `help`, `load`, `show`, `showTitle`,
`context`) are described in
[Sub-resources: listings in tabs](../layout/#sub-resources-listings-in-tabs-subresource).

The field's type can be:

- **a `Listing`**, when the user only reads the rows or runs actions on them;
- **an `AutoCrud` or another crud**, when the user also opens, creates or edits them.

Any other type has no rows to load, so the page fails with a message that names the field.

### Example

```java
public class BookingPage {
    String locator;

    @Subresource(tab = "Messages", context = "bookingLocator=locator")
    Messages messages;
}

public class Messages implements Listing<MessageRow> {
    String bookingLocator;                       // filled in from the booking

    @Override
    public ListingData<MessageRow> search(SearchRequest request, HttpRequest httpRequest) {
        return messageRepository.of(bookingLocator, request);
    }
}
```

For a few rows that travel with the record, a plain `List<Row>` field is enough: it reads like a
listing (see [Icons, tones and totals](/ux-patterns/listing-cells/)) and needs no search.

---

## @Representation

**Target:** `FIELD`

Controls how a field is rendered in read-only / list view. Unlike `@Stereotype`, which controls the input widget in edit mode, `@Representation` governs the display-only presentation.

```java
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Representation {
    FieldStereotype value();
}
```

See [field-types](/java-ui-definition/annotations/field-types/) for the full `FieldStereotype` enum reference.

:::tip[Combining @Representation and @Stereotype]
Both annotations can be placed on the same field to independently control the edit-mode widget and the read-only display.
:::

---

## Enum constant labels

Label an enum constant with `@Label` when its name does not say it:

```java
public enum InvoiceStatus {
    DRAFT,
    @Label("Sent to customer")
    SENT,
    PAID
}
```

### What an enum constant is called without a label

A constant needs no annotation when its name says it. Mateu calls it, in order:

1. by its `@Label` (`@Label("Mark as no-show") NO_SHOW`);
2. by its `toString()`, when the enum overrides it;
3. by its name humanized: `CHECK_OUT` → "Check out", `CheckOut` → "Check out", `ROOM1` → "Room 1".

So in the example above, `DRAFT` and `PAID` need no annotation ("Draft", "Paid"). The .NET (`[Label]` on the member) and Python (the enum's own `__str__`) backends follow the same rule.

The same names are used in **listing and grid cells**: an enum column carries its labels on the
wire (`GridColumn.valueLabels`) and every renderer shows "In house" instead of `IN_HOUSE` — in a
status badge too, whose tone is still picked by the raw value. The row itself keeps the raw
constant, so sorting, filtering, row selection and inline editing work on it exactly as before.

---

## @OptionsLayout

**Target:** `FIELD`

Controls how radio-button or checkbox options are laid out by specifying the number of columns.

```java
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface OptionsLayout {
    int columns() default 1;
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `columns` | `int` | `1` | Number of columns used to display options |

### Example

```java
public class SurveyForm {
    @UseRadioButtons
    @OptionsLayout(columns = 3)
    SatisfactionLevel rating;
}
```
